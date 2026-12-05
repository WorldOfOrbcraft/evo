import { neon } from '@neondatabase/serverless'
import { gunzipSync } from 'node:zlib'

// Read-only backend of the hosted site. Neon Postgres holds the catalogue taxonomy
// (evo_v2.taxon_usage, protocol v1) and the application-data documents
// (evo_site.application_document). This function never writes.
const RELEASE_ALIAS = 'COL26.8'
const DATASET_VERSION = `catalogue-${RELEASE_ALIAS}`
const PAGE = { default: 200, max: 500 }
const RECORD_FIELDS = ['id', 'parentId', 'scientificName', 'authorship', 'rank', 'status', 'sourceDatasetId', 'childCount']
const SEARCH_COUNT_CAP = 10000
const envelope = { schemaVersion: 1, apiVersion: 'v1', protocolVersion: 'v1', datasetVersion: DATASET_VERSION }

let client = null
let summary = null
function database() {
  if (!process.env.DATABASE_URL) throw Object.assign(new Error('DATABASE_URL is not configured'), { status: 503 })
  return client ??= neon(process.env.DATABASE_URL)
}
const release = sql => sql`(SELECT id FROM evo_v2.source_release WHERE authority = 'Catalogue of Life' AND release_key = ${RELEASE_ALIAS})`
const record = row => ({ id: row.id, parentId: row.parent_id, scientificName: row.scientific_name, authorship: row.authorship,
  rank: row.rank, status: row.status, sourceDatasetId: row.source_dataset_id, childCount: row.child_count })
const failure = (status, message) => Object.assign(new Error(message), { status })

function pageArguments(query, fallback = PAGE.default, max = PAGE.max) {
  const requested = Number(query.get('limit') ?? fallback)
  const limit = Number.isFinite(requested) ? Math.max(1, Math.min(max, Math.trunc(requested))) : fallback
  const cursor = query.get('cursor') ?? ''
  if (cursor && !/^\d{1,9}$/.test(cursor)) throw failure(400, 'Invalid cursor')
  return { limit, offset: cursor ? Number(cursor) : 0 }
}

async function capabilities(sql) {
  // The release is immutable, so one warm instance counts the hierarchy once.
  summary ??= sql.transaction([
    sql`SELECT count(*)::int AS nodes FROM evo_v2.taxon_usage WHERE release_id = ${release(sql)} AND in_hierarchy`,
    sql`SELECT u.usage_id AS id, u.parent_id, u.scientific_name, u.authorship, u.rank, u.status, u.source_dataset_id,
        (SELECT count(*)::int FROM evo_v2.taxon_usage c WHERE c.release_id = u.release_id AND c.parent_id = u.usage_id AND c.in_hierarchy) AS child_count
      FROM evo_v2.taxon_usage u WHERE u.release_id = ${release(sql)} AND u.in_hierarchy AND u.parent_id IS NULL
      ORDER BY u.scientific_name, u.usage_id`,
  ], { readOnly: true }).catch(error => { summary = null; throw error })
  const [[{ nodes }], roots] = await summary
  if (!nodes || !roots.length) throw failure(503, `Catalogue release ${RELEASE_ALIAS} is not loaded`)
  return { ...envelope, appVersion: 'evo-neon-read-api', profiles: { 'web-light': { available: true, offline: false, scope: 'full' } },
    features: ['catalogue-tree', 'catalogue-taxon', 'accepted-name-prefix-search'],
    treeIndex: { representation: 'packed-adjacency', nodeCount: nodes, rootCount: roots.length, paging: 'offset-cursor',
      children: 'direct-children', windowed: true, releaseAlias: RELEASE_ALIAS, recordEndpoint: '/v1/catalogue/taxa/{id}',
      childrenEndpoint: '/v1/catalogue/taxa/{id}/children', pageSize: PAGE, recordFields: RECORD_FIELDS },
    treeRoots: roots.map(record) }
}

async function taxon(sql, id) {
  const rows = await sql`SELECT u.usage_id AS id, u.parent_id, u.scientific_name, u.authorship, u.rank, u.status, u.source_dataset_id,
      (SELECT count(*)::int FROM evo_v2.taxon_usage c WHERE c.release_id = u.release_id AND c.parent_id = u.usage_id AND c.in_hierarchy) AS child_count
    FROM evo_v2.taxon_usage u WHERE u.release_id = ${release(sql)} AND u.usage_id = ${id}`
  if (!rows.length) throw failure(404, `Catalogue taxon ${id} was not found`)
  return { ...envelope, entityId: id, record: record(rows[0]), releaseAlias: RELEASE_ALIAS }
}

async function children(sql, id, query) {
  const { limit, offset } = pageArguments(query)
  const [rows, [{ total }]] = await sql.transaction([
    sql`SELECT u.usage_id AS id, u.parent_id, u.scientific_name, u.authorship, u.rank, u.status, u.source_dataset_id,
        (SELECT count(*)::int FROM evo_v2.taxon_usage c WHERE c.release_id = u.release_id AND c.parent_id = u.usage_id AND c.in_hierarchy) AS child_count
      FROM evo_v2.taxon_usage u WHERE u.release_id = ${release(sql)} AND u.parent_id = ${id} AND u.in_hierarchy
      ORDER BY u.scientific_name, u.usage_id LIMIT ${limit + 1} OFFSET ${offset}`,
    sql`SELECT count(*)::int AS total FROM evo_v2.taxon_usage WHERE release_id = ${release(sql)} AND parent_id = ${id} AND in_hierarchy`,
  ], { readOnly: true, isolationLevel: 'RepeatableRead' })
  return { ...envelope, parentId: id, queryStatus: 'catalogue-direct-children', records: rows.slice(0, limit).map(record), total, limit,
    ...(rows.length > limit ? { nextCursor: String(offset + limit) } : {}) }
}

async function searchNames(sql, query) {
  const text = (query.get('q') ?? '').trim()
  const normalized = text.toLowerCase()
  if (normalized.length < 3 || normalized.length > 120) throw failure(400, 'Name search needs 3 to 120 characters')
  const { limit, offset } = pageArguments(query, 24, 100)
  // Prefix match on the lower-cased accepted name; LIKE metacharacters are literals.
  const pattern = `${normalized.replace(/[\\%_]/g, '\\$&')}%`
  const [rows, [{ total }]] = await sql.transaction([
    sql`SELECT usage_id AS id, parent_id, scientific_name, authorship, status, source_dataset_id
      FROM evo_v2.taxon_usage WHERE release_id = ${release(sql)} AND in_hierarchy AND lower(scientific_name) LIKE ${pattern}
      ORDER BY lower(scientific_name), usage_id LIMIT ${limit + 1} OFFSET ${offset}`,
    sql`SELECT count(*)::int AS total FROM (SELECT 1 FROM evo_v2.taxon_usage
      WHERE release_id = ${release(sql)} AND in_hierarchy AND lower(scientific_name) LIKE ${pattern} LIMIT ${SEARCH_COUNT_CAP}) matched`,
  ], { readOnly: true, isolationLevel: 'RepeatableRead' })
  return { ...envelope, query: text, normalizedQuery: normalized, totalMatches: total, limit,
    records: rows.slice(0, limit).map(row => ({ id: row.id, kind: 'catalogue-name',
      title: row.authorship && row.scientific_name.endsWith(row.authorship) ? row.scientific_name.slice(0, -row.authorship.length).trim() : row.scientific_name,
      authorship: row.authorship, status: row.status, acceptedId: null, parentId: row.parent_id, sourceDatasetId: row.source_dataset_id,
      source: `Catalogue of Life ${RELEASE_ALIAS} · accepted names`, recordUrl: `/v1/catalogue/taxa/${encodeURIComponent(row.id)}` })),
    ...(rows.length > limit ? { nextCursor: String(offset + limit) } : {}) }
}

// One application-data document, stored gzip-compressed and passed through as is.
async function sendDocument(sql, request, response, path) {
  if (path.length > 200 || !/^[A-Za-z0-9._-]+(\/[A-Za-z0-9._-]+)*\.json$/.test(path) || path.includes('..')) throw failure(400, 'Invalid document path')
  const tag = String(request.headers?.['if-none-match'] ?? '')
  const [row] = await sql`SELECT sha256, encode(body_gzip, 'base64') AS body FROM evo_site.application_document WHERE path = ${path}`
  if (!row) throw failure(404, `Application document ${path} was not found`)
  const etag = `"${row.sha256}"`
  response.setHeader('ETag', etag)
  response.setHeader('Vary', 'Accept-Encoding')
  // Content changes with a database write, so the CDN keeps a copy only briefly.
  response.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300, stale-while-revalidate=86400')
  response.setHeader('X-Content-Type-Options', 'nosniff')
  if (tag.split(',').some(value => value.trim().replace(/^W\//, '') === etag)) { response.statusCode = 304; response.end(); return }
  const compressed = Buffer.from(row.body, 'base64')
  const gzip = /gzip/.test(String(request.headers?.['accept-encoding'] ?? ''))
  response.statusCode = 200
  response.setHeader('Content-Type', 'application/json; charset=utf-8')
  if (gzip) response.setHeader('Content-Encoding', 'gzip')
  response.end(gzip ? compressed : gunzipSync(compressed))
}

export default async function handler(request, response) {
  const send = (status, body, cache) => {
    response.statusCode = status
    response.setHeader('Content-Type', 'application/json; charset=utf-8')
    response.setHeader('Cache-Control', cache)
    response.setHeader('X-Content-Type-Options', 'nosniff')
    response.end(JSON.stringify(body))
  }
  try {
    if (request.method !== 'GET' && request.method !== 'HEAD') throw failure(405, 'This API is read-only')
    const url = new URL(request.url, 'https://evo.invalid')
    const route = (url.searchParams.get('path') ?? '').split('/').filter(Boolean).map(decodeURIComponent)
    const sql = database()
    const document = url.searchParams.get('document')
    if (document !== null) { await sendDocument(sql, request, response, document); return }
    let body
    if (route.length === 1 && route[0] === 'capabilities') body = await capabilities(sql)
    else if (route.length === 1 && route[0] === 'health') body = { ...envelope, status: 'ok', storage: 'postgres', ...(await sql`SELECT 1 AS ok`)[0] }
    else if (route[0] === 'catalogue' && route[1] === 'taxa' && route[2] && route[2].length <= 80 && route.length === 3) body = await taxon(sql, route[2])
    else if (route[0] === 'catalogue' && route[1] === 'taxa' && route[2] && route[2].length <= 80 && route[3] === 'children' && route.length === 4) body = await children(sql, route[2], url.searchParams)
    else if (route[0] === 'search' && route[1] === 'names' && route.length === 2) body = await searchNames(sql, url.searchParams)
    else throw failure(404, 'Endpoint not found')
    // One immutable catalogue release: the CDN may answer repeat reads.
    send(200, body, route[0] === 'health' ? 'no-store' : 'public, max-age=300, s-maxage=86400, stale-while-revalidate=604800')
  } catch (error) {
    const status = Number.isInteger(error?.status) ? error.status : 500
    send(status, { error: { message: status === 500 ? 'Evo backend failed to read the catalogue' : error.message } }, 'no-store')
  }
}
