// Performance budgets for the hosted build (site/evo). Fails when a budget is
// exceeded. Sizes are gzip level 9 bytes, the encoding the CDN serves at minimum.
//
//   node scripts/perf/check.mjs [--dir site/evo]
//
// Budgets record the results of the fifth round, 2026-12-09 (Orbcraft 0.14.3), kept in the sixth (0.14.4) and later rounds
// (the map vector worker set in the eighth, Orbcraft 0.15.0, again in the ninth, 0.15.2 and the projection choice, and in the tenth, 0.15.3, to its measured size plus 2%;
// all scripts raised in the ninth by the map's projections, guides and fossil download plus 2%; both set again in the tenth and the eleventh, 0.15.4, to their measured size plus 2%,
// where the eleventh also gives the terrain worker a budget of its measured size plus 2%; the map vector worker set again in the twelfth, 0.15.5, to its measured size plus 2%),
// with about 3–10% headroom (15% on the 2.6 KiB evidence chunk); raise one only with a measured reason written into
// docs/performance.md.
import { readFile, readdir, stat } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'
import { join } from 'node:path'

const option = (name, fallback) => { const index = process.argv.indexOf(name); return index < 0 ? fallback : process.argv[index + 1] }
const dir = option('--dir', 'site/evo')
const KiB = 1024

export const BUDGETS = {
  firstScreenRequests: 18,
  firstScreenGzip: 125 * KiB,
  largestScriptGzip: 330 * KiB, // the DuckDB SQL worker, loaded only by the data lab
  largestPageChunkGzip: 110 * KiB, // any chunk other than the SQL worker
  scriptsGzip: 1072 * KiB, // eleventh round, Orbcraft 0.15.4 and its CSV writer: 1,076,487 bytes (tenth: 1,076,362)
  mapVectorWorkerGzip: 28.0 * KiB, // draws the map's vectors with viewGeometry (Orbcraft 0.23.0 and 0.24.0: 27.4 KiB, library growth since 0.15.5 with no worker change; 0.15.5: 27,119 bytes)
  terrainWorkerGzip: 16.8 * KiB, // PALEOMAP terrain for the map (Orbcraft 0.24.0 with the grid hillshade relief: 16.4 KiB; 0.23.0 and 0.24.0 without it: 15.5 KiB; 0.15.4: 14,570 bytes)
  contentPacksGzip: 120 * KiB,
  homeApplicationDataGzip: 88 * KiB, // documents the map and tree read at start
  // Scripts a route adds to the first screen plus the documents they read.
  mapRouteGzip: 72 * KiB, // ExplorerWorkspace: map and timeline behind every page (the navigation tree loads after, since round 14)
  eventsRouteGzip: 115 * KiB, // events directory and headings (outline, no evidence)
  researchRouteGzip: 14 * KiB, // research hub
  eventEvidenceGzip: 255 * KiB, // an opened event's evidence, claims and sources
  ledgerRouteGzip: 68 * KiB, // the extinction ledger: cards without their evidence
  ledgerEvidenceChunkGzip: 3 * KiB, // the largest of the ledger's per-event evidence chunks
  ledgerEvidenceGzip: 96 * KiB, // all of them
  snapshotDocuments: 26, // 21 hosted documents plus the derived taxon-profile (core, details, names), timeline and event projections
}
// Application documents the home route reads at start (measured by scripts/perf/pages.mjs).
const HOME_DOCUMENTS = ['manifest-summary.json', 'events~timeline.json', 'navigation/atlas-ontology.json',
  'registry/taxon-profiles~names.json', 'registry/package-registry.json', 'period-map-metadata.json', 'pages-preview.json']

const gzip = async file => gzipSync(await readFile(file), { level: 9 }).byteLength
const html = await readFile(join(dir, 'index.html'), 'utf8')
const first = ['index.html', ...new Set([...html.matchAll(/(?:src|href)="\/evo\/([^"]+\.(?:js|css))"/g)].map(match => match[1]))]
let firstGzip = 0
for (const path of first) firstGzip += await gzip(join(dir, path))
// The ledger's evidence chunks (one per event, claims and sources) are data, not code:
// they are measured on their own and left out of the script totals.
const manifest = JSON.parse(await readFile(join(dir, '.vite/manifest.json'), 'utf8'))
const evidenceFiles = new Set(Object.values(manifest).filter(chunk => chunk.src?.startsWith('virtual:evo-ledger-evidence/')).map(chunk => chunk.file.slice('assets/'.length)))
const scripts = [], evidence = []
for (const name of await readdir(join(dir, 'assets'))) if (name.endsWith('.js')) (evidenceFiles.has(name) ? evidence : scripts).push({ name, gzip: await gzip(join(dir, 'assets', name)) })
scripts.sort((a, b) => b.gzip - a.gzip)
evidence.sort((a, b) => b.gzip - a.gzip)
let packs = 0
for (const name of await readdir(join(dir, 'packs'))) packs += await gzip(join(dir, 'packs', name))
const snapshot = JSON.parse(await readFile(join(dir, 'application-data-snapshot/index.json'), 'utf8'))
let home = 0
for (const path of HOME_DOCUMENTS) {
  const file = join(dir, 'application-data-snapshot', path)
  if ((await stat(file).catch(() => null))?.isFile()) home += await gzip(file)
}

// A lazily loaded entry's chunks beyond the first screen and the application
// documents those chunks read (from the Vite manifest).
const closure = (key, seen = new Set()) => {
  if (seen.has(key)) return seen
  seen.add(key)
  for (const dependency of manifest[key]?.imports ?? []) closure(dependency, seen)
  return seen
}
const startup = closure('index.html')
async function routeGzip(entry) {
  if (!manifest[entry]) throw new Error(`${entry} is not an entry of the build`)
  let bytes = 0
  const documents = new Set()
  for (const chunk of closure(entry)) {
    if (startup.has(chunk)) continue
    const file = join(dir, manifest[chunk].file)
    bytes += await gzip(file)
    for (const match of (await readFile(file, 'utf8')).matchAll(/\w\(`([\w~./-]+\.json)`\)|\w\("([\w~./-]+\.json)"\)/g)) documents.add(match[1] ?? match[2])
  }
  for (const path of documents) {
    const file = join(dir, 'application-data-snapshot', path)
    if ((await stat(file).catch(() => null))?.isFile()) bytes += await gzip(file)
  }
  return bytes
}

const measured = {
  firstScreenRequests: first.length,
  firstScreenGzip: firstGzip,
  largestScriptGzip: scripts[0]?.gzip ?? 0,
  largestPageChunkGzip: scripts.find(script => !script.name.startsWith('sql.worker'))?.gzip ?? 0,
  scriptsGzip: scripts.reduce((sum, script) => sum + script.gzip, 0),
  mapVectorWorkerGzip: scripts.find(script => script.name.startsWith('mapVectors.worker-'))?.gzip ?? Infinity,
  terrainWorkerGzip: scripts.find(script => script.name.startsWith('paleotopography.worker-'))?.gzip ?? Infinity,
  contentPacksGzip: packs,
  homeApplicationDataGzip: home,
  mapRouteGzip: await routeGzip('src/components/explorer/ExplorerWorkspace.tsx'),
  eventsRouteGzip: await routeGzip('src/components/catalog/EventPages.tsx'),
  researchRouteGzip: await routeGzip('src/components/pages/PortalPages.tsx'),
  eventEvidenceGzip: await gzip(join(dir, 'application-data-snapshot/events~evidence.json')),
  ledgerRouteGzip: await routeGzip('src/components/extinctions/ExtinctionLedgerPage.tsx'),
  ledgerEvidenceChunkGzip: evidence[0]?.gzip ?? 0,
  ledgerEvidenceGzip: evidence.reduce((sum, chunk) => sum + chunk.gzip, 0),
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
