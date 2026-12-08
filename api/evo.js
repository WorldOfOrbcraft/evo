import { createHash } from 'node:crypto'
import { brotliDecompressSync, gunzipSync, gzipSync } from 'node:zlib'
import { neon } from '@neondatabase/serverless'
import { lazyOnce } from '@dajiaohuang/orbcraft/data/concurrency'
import { HttpError, NO_STORE, cacheControl, parseOffsetPage, readOnlyHandler, sendCached, sendJson } from '@dajiaohuang/orbcraft/server'
import { catalogueDocumentPaths, isCatalogueManifest, projectCatalogueDocument } from '../scripts/catalogue-documents.mjs'
import { derivedDocuments } from '../scripts/document-projections.mjs'

// Read-only backend of the hosted site. Neon Postgres holds the catalogue taxonomy
// (evo_v2.taxon_usage, protocol v1) and the application-data documents
// (evo_site.application_document). This function never writes.
const RELEASE_ALIAS = 'COL26.8'
const DATASET_VERSION = `catalogue-${RELEASE_ALIAS}`
const PAGE = { default: 200, max: 500 }
const RECORD_FIELDS = ['id', 'parentId', 'scientificName', 'authorship', 'rank', 'status', 'sourceDatasetId', 'childCount']
const SEARCH_COUNT_CAP = 10000
// The catalogue release is immutable and the documents change only with a
// loader run, which is followed by a deployment (and a fresh CDN cache). The CDN
// keeps a day, refreshes in the background for a week and keeps answering from
// its copy for a week while the database is unavailable.
const RELEASE_CACHE = cacheControl({ public: true, maxAge: 300, sMaxAge: 86400, staleWhileRevalidate: 604800, staleIfError: 604800 })
const DOCUMENT_CACHE = RELEASE_CACHE
// A snapshot answer stands in for a failed database read. The snapshot is the same release, so the CDN may keep serving it while it
// revalidates; a short shared max-age lets a recovered database take over soon.
const FALLBACK_CACHE = cacheControl({ public: true, maxAge: 60, sMaxAge: 300, staleWhileRevalidate: 86400, staleIfError: 604800 })
// After a failed read this instance answers from the snapshot for a minute
// instead of waiting on the database for every document.
const DATABASE_RETRY_MS = 60 * 1000
let databaseDownUntil = 0
// A warm instance reuses document rows for ten minutes.
const ROW_TTL_MS = 10 * 60 * 1000
const rowCache = new Map()
const envelope = { schemaVersion: 1, apiVersion: 'v1', protocolVersion: 'v1', datasetVersion: DATASET_VERSION }

let client = null
function database() {
  if (!process.env.DATABASE_URL) throw new HttpError(503, 'DATABASE_URL is not configured')
  return client ??= neon(process.env.DATABASE_URL)
}
const release = sql => sql`(SELECT id FROM evo_v2.source_release WHERE authority = 'Catalogue of Life' AND release_key = ${RELEASE_ALIAS})`
const record = row => ({ id: row.id, parentId: row.parent_id, scientificName: row.scientific_name, authorship: row.authorship,
  rank: row.rank, status: row.status, sourceDatasetId: row.source_dataset_id, childCount: row.child_count })
const failure = (status, message) => new HttpError(status, message)

// The release is immutable, so one warm instance counts the hierarchy once; a failed count is retried.
const summary = lazyOnce(() => {
  const sql = database()
  return sql.transaction([
    sql`SELECT count(*)::int AS nodes FROM evo_v2.taxon_usage WHERE release_id = ${release(sql)} AND in_hierarchy`,
    sql`SELECT u.usage_id AS id, u.parent_id, u.scientific_name, u.authorship, u.rank, u.status, u.source_dataset_id,
        (SELECT count(*)::int FROM evo_v2.taxon_usage c WHERE c.release_id = u.release_id AND c.parent_id = u.usage_id AND c.in_hierarchy) AS child_count
      FROM evo_v2.taxon_usage u WHERE u.release_id = ${release(sql)} AND u.in_hierarchy AND u.parent_id IS NULL
      ORDER BY u.scientific_name, u.usage_id`,
  ], { readOnly: true })
})

async function capabilities() {
  const [[{ nodes }], roots] = await summary()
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
  const page = parseOffsetPage(query, { limit: PAGE.default, max: PAGE.max })
  const [rows, [{ total }]] = await sql.transaction([
    sql`SELECT u.usage_id AS id, u.parent_id, u.scientific_name, u.authorship, u.rank, u.status, u.source_dataset_id,
        (SELECT count(*)::int FROM evo_v2.taxon_usage c WHERE c.release_id = u.release_id AND c.parent_id = u.usage_id AND c.in_hierarchy) AS child_count
      FROM evo_v2.taxon_usage u WHERE u.release_id = ${release(sql)} AND u.parent_id = ${id} AND u.in_hierarchy
      ORDER BY u.scientific_name, u.usage_id LIMIT ${page.probe} OFFSET ${page.offset}`,
    sql`SELECT count(*)::int AS total FROM evo_v2.taxon_usage WHERE release_id = ${release(sql)} AND parent_id = ${id} AND in_hierarchy`,
  ], { readOnly: true, isolationLevel: 'RepeatableRead' })
  const { records, ...next } = page.page(rows)
  return { ...envelope, parentId: id, queryStatus: 'catalogue-direct-children', records: records.map(record), total, limit: page.limit, ...next }
}

async function searchNames(sql, query) {
  const text = (query.get('q') ?? '').trim()
  const normalized = text.toLowerCase()
  if (normalized.length < 3 || normalized.length > 120) throw failure(400, 'Name search needs 3 to 120 characters')
  const page = parseOffsetPage(query, { limit: 24, max: 100 })
  // Prefix match on the lower-cased accepted name; LIKE metacharacters are literals.
  const pattern = `${normalized.replace(/[\\%_]/g, '\\$&')}%`
  const [rows, [{ total }]] = await sql.transaction([
    sql`SELECT usage_id AS id, parent_id, scientific_name, authorship, status, source_dataset_id
      FROM evo_v2.taxon_usage WHERE release_id = ${release(sql)} AND in_hierarchy AND lower(scientific_name) LIKE ${pattern}
      ORDER BY lower(scientific_name), usage_id LIMIT ${page.probe} OFFSET ${page.offset}`,
    sql`SELECT count(*)::int AS total FROM (SELECT 1 FROM evo_v2.taxon_usage
      WHERE release_id = ${release(sql)} AND in_hierarchy AND lower(scientific_name) LIKE ${pattern} LIMIT ${SEARCH_COUNT_CAP}) matched`,
  ], { readOnly: true, isolationLevel: 'RepeatableRead' })
  const { records, ...next } = page.page(rows)
  return { ...envelope, query: text, normalizedQuery: normalized, totalMatches: total, limit: page.limit,
    records: records.map(row => ({ id: row.id, kind: 'catalogue-name',
      title: row.authorship && row.scientific_name.endsWith(row.authorship) ? row.scientific_name.slice(0, -row.authorship.length).trim() : row.scientific_name,
      authorship: row.authorship, status: row.status, acceptedId: null, parentId: row.parent_id, sourceDatasetId: row.source_dataset_id,
      source: `Catalogue of Life ${RELEASE_ALIAS} · accepted names`, recordUrl: `/v1/catalogue/taxa/${encodeURIComponent(row.id)}` })),
    ...next }
}

// Neon documents pass through as gzip. The deployment owns the current
// chronology and extinction projections, which accompany the matching site build.
async function sendDocument(request, response, path) {
  if (path.length > 200 || !/^[A-Za-z0-9._~-]+(\/[A-Za-z0-9._~-]+)*\.json$/.test(path) || path.includes('..')) throw failure(400, 'Invalid document path')
  if (path === 'time-scale.json') {
    // The deployment's own chronology; the snapshot holds the same JSON and its Brotli copy.
    response.setHeader('Vary', 'Accept-Encoding')
    const host = request.headers['x-forwarded-host'] ?? request.headers.host
    if (host && acceptsBrotli(request) && await sendBrotliSnapshot(request, response, host, path, DOCUMENT_CACHE, 'deployment')) return
    const { sha256, body } = projectCatalogueDocument(path)
    sendCached(request, response, { etag: sha256, body, gzip: true, cacheControl: DOCUMENT_CACHE })
    return
  }
  const derived = derivedDocuments.get(path)
  const stored = derived?.sources ?? [path]
  const eventPath = isCatalogueManifest(path) ? 'events.json' : stored[0]
  let rows
  try {
    rows = await documentRows([...new Set([...stored, eventPath])])
  } catch (error) {
    if (Date.now() >= databaseDownUntil) databaseDownUntil = Date.now() + DATABASE_RETRY_MS
    console.error(`application document ${path}: database read failed (${error?.message ?? error}); serving the snapshot`)
    if (!await sendSnapshot(request, response, path)) throw error
    return
  }
  const sourceRows = stored.map(source => rows.get(source))
  if (sourceRows.some(row => !row)) throw failure(404, `Application document ${path} was not found`)
  const row = sourceRows[0]
  const eventRow = rows.get(eventPath)
  if (!eventRow) throw failure(503, 'The application event catalogue is unavailable')
  const { sha256, body } = derived ? projectDerived(path, derived, sourceRows)
    : catalogueDocumentPaths.has(path) ? projectCatalogueDocument(path, row, eventRow)
    : { sha256: row.sha256, body: Buffer.from(row.body, 'base64') }
  sendCached(request, response, { etag: sha256, body, gzip: true, cacheControl: DOCUMENT_CACHE })
}

// A derived document is projected once per stored revision and warm instance.
const derivedCache = new Map()
function projectDerived(path, derived, rows) {
  const source = rows.map(row => row.sha256).join(':')
  const cached = derivedCache.get(path)
  if (cached?.source === source) return cached.document
  const json = JSON.stringify(derived.project(...rows.map(row => JSON.parse(gunzipSync(Buffer.from(row.body, 'base64'))))))
  const document = { sha256: createHash('sha256').update(json).digest('hex'), body: gzipSync(json) }
  derivedCache.set(path, { source, document })
  return document
}

async function documentRows(paths) {
  const now = Date.now(), rows = new Map(), missing = []
  for (const path of paths) {
    const cached = rowCache.get(path)
    if (cached && now - cached.at < ROW_TTL_MS) rows.set(path, cached.row)
    else missing.push(path)
  }
  if (missing.length && Date.now() < databaseDownUntil) throw new Error('database marked unavailable after a recent failure')
  if (missing.length) {
    // Paths are read two at a time with the IN form, the shape the Neon HTTP
    // driver has served in production; a derived document may read five.
    const sql = database()
    const pairs = []
    for (let index = 0; index < missing.length; index += 2) pairs.push([missing[index], missing[index + 1] ?? missing[index]])
    for (const result of await Promise.all(pairs.map(([first, second]) => sql`SELECT path, sha256, encode(body_gzip, 'base64') AS body
      FROM evo_site.application_document WHERE path IN (${first}, ${second})`))) {
      for (const row of result) {
        rows.set(row.path, row)
        rowCache.set(row.path, { at: now, row })
      }
    }
  }
  return rows
}

// The build writes the same projected documents to /evo/application-data-snapshot/,
// each beside its Brotli copy (<path>.br, quality 11).
async function sendSnapshot(request, response, path) {
  const host = request.headers['x-forwarded-host'] ?? request.headers.host
  if (!host) return false
  // Both encodings of a snapshot answer share the URL.
  response.setHeader('Vary', 'Accept-Encoding')
  if (acceptsBrotli(request) && await sendBrotliSnapshot(request, response, host, path, FALLBACK_CACHE, 'snapshot')) return true
  try {
    const snapshot = await fetch(`https://${host}/evo/application-data-snapshot/${path}`, { signal: AbortSignal.timeout(8000) })
    if (!snapshot.ok) return false
    const body = Buffer.from(await snapshot.arrayBuffer())
    response.setHeader('X-Evo-Source', 'snapshot')
    sendCached(request, response, { etag: createHash('sha256').update(body).digest('hex'), body, cacheControl: FALLBACK_CACHE })
    return true
  } catch {
    return false
  }
}

// The CDN compresses an answer itself, and much less than the build does
// (navigation/atlas-ontology.json 56.0 kB instead of 34.6), so a client that
// accepts Brotli gets the build's bytes as they are. A copy that does not decode
// (missing, or decoded on the way) leaves the answer to sendSnapshot's JSON path.
const acceptsBrotli = request => /\bbr\b/.test(request.headers['accept-encoding'] ?? '')
async function sendBrotliSnapshot(request, response, host, path, cacheControl, source) {
  try {
    const snapshot = await fetch(`https://${host}/evo/application-data-snapshot/${path}.br`, { signal: AbortSignal.timeout(8000) })
    if (!snapshot.ok) return false
    const body = Buffer.from(await snapshot.arrayBuffer())
    const etag = `"${createHash('sha256').update(brotliDecompressSync(body)).digest('hex')}-br"`
    response.setHeader('X-Evo-Source', source)
    response.setHeader('ETag', etag)
    response.setHeader('Cache-Control', cacheControl)
    if ((request.headers['if-none-match'] ?? '').split(/\s*,\s*/).some(tag => tag.replace(/^W\//, '') === etag)) {
      response.statusCode = 304
      response.end()
      return true
    }
    response.statusCode = 200
    response.setHeader('Content-Type', 'application/json; charset=utf-8')
    response.setHeader('Content-Encoding', 'br')
    response.setHeader('Content-Length', String(body.byteLength))
    response.end(request.method === 'HEAD' ? undefined : body)
    return true
  } catch {
    return false
  }
}

// Methods other than GET and HEAD get 405; errors without an HTTP status get a generic 500.
export default readOnlyHandler(async ({ url, request, response }) => {
  const route = (url.searchParams.get('path') ?? '').split('/').filter(Boolean).map(decodeURIComponent)
  const document = url.searchParams.get('document')
  if (document !== null) { await sendDocument(request, response, document); return }
  const sql = database()
  let body
  if (route.length === 1 && route[0] === 'capabilities') body = await capabilities()
  else if (route.length === 1 && route[0] === 'health') body = { ...envelope, status: 'ok', storage: 'postgres', ...(await sql`SELECT 1 AS ok`)[0] }
  else if (route[0] === 'catalogue' && route[1] === 'taxa' && route[2] && route[2].length <= 80 && route.length === 3) body = await taxon(sql, route[2])
  else if (route[0] === 'catalogue' && route[1] === 'taxa' && route[2] && route[2].length <= 80 && route[3] === 'children' && route.length === 4) body = await children(sql, route[2], url.searchParams)
  else if (route[0] === 'search' && route[1] === 'names' && route.length === 2) body = await searchNames(sql, url.searchParams)
  else throw failure(404, 'Endpoint not found')
  // One immutable catalogue release: the CDN may answer repeat reads.
  sendJson(response, 200, body, route[0] === 'health' ? NO_STORE : RELEASE_CACHE)
}, { internalErrorMessage: 'Evo backend failed to read the catalogue' })
