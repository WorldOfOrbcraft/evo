// Performance budgets for the hosted build (site/evo). Fails when a budget is
// exceeded. Sizes are gzip level 9 bytes, the encoding the CDN serves at minimum.
//
//   node scripts/perf/check.mjs [--dir site/evo]
//
// Budgets record the 2026-12-08 results with about 10% headroom; raise one only
// with a measured reason written into docs/performance.md.
import { readFile, readdir, stat } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'
import { join } from 'node:path'

const option = (name, fallback) => { const index = process.argv.indexOf(name); return index < 0 ? fallback : process.argv[index + 1] }
const dir = option('--dir', 'site/evo')
const KiB = 1024

export const BUDGETS = {
  firstScreenRequests: 20,
  firstScreenGzip: 150 * KiB,
  largestScriptGzip: 350 * KiB, // the DuckDB SQL worker, loaded only by the data lab
  largestPageChunkGzip: 120 * KiB, // any chunk other than the SQL worker
  scriptsGzip: 1150 * KiB,
  contentPacksGzip: 120 * KiB,
  homeApplicationDataGzip: 330 * KiB, // documents the map and tree read at start
  snapshotDocuments: 26, // 22 hosted documents plus the derived taxon-profile and timeline projections
}
// Application documents the home route reads at start (measured by scripts/perf/pages.mjs).
const HOME_DOCUMENTS = ['manifest-summary.json', 'events~timeline.json', 'time-scale.json', 'navigation/atlas-ontology.json',
  'registry/taxon-profiles~core.json', 'registry/package-registry.json', 'period-map-metadata.json', 'pages-preview.json']

const gzip = async file => gzipSync(await readFile(file), { level: 9 }).byteLength
const html = await readFile(join(dir, 'index.html'), 'utf8')
const first = ['index.html', ...new Set([...html.matchAll(/(?:src|href)="\/evo\/([^"]+\.(?:js|css))"/g)].map(match => match[1]))]
let firstGzip = 0
for (const path of first) firstGzip += await gzip(join(dir, path))
const scripts = []
for (const name of await readdir(join(dir, 'assets'))) if (name.endsWith('.js')) scripts.push({ name, gzip: await gzip(join(dir, 'assets', name)) })
scripts.sort((a, b) => b.gzip - a.gzip)
let packs = 0
for (const name of await readdir(join(dir, 'packs'))) packs += await gzip(join(dir, 'packs', name))
const snapshot = JSON.parse(await readFile(join(dir, 'application-data-snapshot/index.json'), 'utf8'))
let home = 0
for (const path of HOME_DOCUMENTS) {
  const file = join(dir, 'application-data-snapshot', path)
  if ((await stat(file).catch(() => null))?.isFile()) home += await gzip(file)
}

const measured = {
  firstScreenRequests: first.length,
  firstScreenGzip: firstGzip,
  largestScriptGzip: scripts[0]?.gzip ?? 0,
  largestPageChunkGzip: scripts.find(script => !script.name.startsWith('sql.worker'))?.gzip ?? 0,
  scriptsGzip: scripts.reduce((sum, script) => sum + script.gzip, 0),
  contentPacksGzip: packs,
  homeApplicationDataGzip: home,
  snapshotDocuments: Object.keys(snapshot.documents).length,
}
let failed = 0
for (const [key, budget] of Object.entries(BUDGETS)) {
  const value = measured[key]
  const over = value > budget
  if (over) failed++
  const show = number => key.endsWith('Gzip') ? `${(number / KiB).toFixed(1)} KiB` : String(number)
  console.log(`${over ? 'OVER' : 'ok  '} ${key.padEnd(26)} ${show(value).padStart(12)} / ${show(budget)}`)
}
if (failed) {
  console.error(`${failed} performance budget(s) exceeded`)
  process.exitCode = 1
}
