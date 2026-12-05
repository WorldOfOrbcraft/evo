// Publishes the application-data documents that the hosted site fetches from
// /evo/application-data/ into Neon (evo_site.application_document).
//
//   node --env-file=.env.local database/load-application-data.mjs                 # from the published data site
//   node --env-file=.env.local database/load-application-data.mjs --from <dir>    # from a local directory
//   ... --only registry/taxon-profiles.json                                       # one document
//   ... --dry-run
//
// A document is rewritten only when its SHA-256 changed. Nothing is deleted.
import { neon } from '@neondatabase/serverless'
import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { readFile, readdir } from 'node:fs/promises'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const option = name => { const index = process.argv.indexOf(name); return index < 0 ? null : process.argv[index + 1] }
const from = option('--from'), only = option('--only'), dryRun = process.argv.includes('--dry-run')
const hosted = JSON.parse(await readFile(join(root, 'hosted-data.json'), 'utf8'))
if (process.env.NEON_PROJECT_ID !== 'dry-pine-48288359') throw new Error('Refusing to write to an unknown Neon project')
const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL
if (!url) throw new Error('DATABASE_URL is not configured')
const sql = neon(url)

// Same discovery as scripts/build-hosted-data.mjs: every data/*.json that src imports.
const data = join(root, 'data'), paths = new Set(['manifest-summary.json'])
for (const source of await readdir(join(root, 'src'), { recursive: true })) {
  if (!/\.[jt]sx?$/.test(source)) continue
  const file = join(root, 'src', source)
  for (const [, path] of (await readFile(file, 'utf8')).matchAll(/['"](\.[^'"\n]+\.json)(?:\?raw)?['"]/g)) {
    const resolved = resolve(dirname(file), path)
    if (resolved.startsWith(data + sep)) paths.add(relative(data, resolved).split(sep).join('/'))
  }
}
const selected = [...paths].filter(path => !only || path === only).sort()
if (!selected.length) throw new Error('No application-data document selected')

async function read(path) {
  if (from) return readFile(join(resolve(from), path))
  const response = await fetch(`${hosted.origin}/application-data/${path}`)
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`)
  return Buffer.from(await response.arrayBuffer())
}

if (!dryRun) for (const statement of (await readFile(join(root, 'database/site-schema.sql'), 'utf8')).split(/;\s*$/m).map(part => part.replace(/^--.*$/gm, '').trim()).filter(Boolean)) await sql.query(statement)
const existing = dryRun ? new Map() : new Map((await sql`SELECT path, sha256 FROM evo_site.application_document`).map(row => [row.path, row.sha256]))
const origin = from ? `local:${hosted.datasetVersion}` : `${hosted.origin}:${hosted.datasetVersion}`
let written = 0, unchanged = 0, missing = 0
for (const path of selected) {
  let bytes
  try { bytes = await read(path) } catch (error) { missing++; console.log(`missing    ${path} (${error.message})`); continue }
  JSON.parse(bytes.toString('utf8')) // A document that is not JSON never reaches the site.
  const sha256 = createHash('sha256').update(bytes).digest('hex')
  if (existing.get(path) === sha256) { unchanged++; continue }
  const body = gzipSync(bytes, { level: 9 })
  if (body.byteLength > 4 * 1048576) throw new Error(`${path}: ${body.byteLength} compressed bytes exceed the 4 MiB function response budget`)
  if (!dryRun) {
    await sql`INSERT INTO evo_site.application_document (path, sha256, source_bytes, body_gzip, origin)
      VALUES (${path}, ${sha256}, ${bytes.byteLength}, decode(${body.toString('base64')}, 'base64'), ${origin})
      ON CONFLICT (path) DO UPDATE SET sha256 = excluded.sha256, source_bytes = excluded.source_bytes,
        body_gzip = excluded.body_gzip, origin = excluded.origin, updated_at = now()`
    const [row] = await sql`SELECT sha256, octet_length(body_gzip)::int AS stored FROM evo_site.application_document WHERE path = ${path}`
    if (row?.sha256 !== sha256 || row.stored !== body.byteLength) throw new Error(`${path}: read-back differs from what was written`)
  }
  written++
  console.log(`${dryRun ? 'would write' : 'written'} ${path} ${bytes.byteLength} -> ${body.byteLength} bytes`)
}
console.log(JSON.stringify({ documents: selected.length, written, unchanged, missing, dryRun, origin }))
if (missing) process.exitCode = 1
