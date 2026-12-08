// Size report for the hosted build in site/evo: every file's raw, gzip and
// brotli bytes, the first-screen request set and the largest files.
//
//   node scripts/perf/bundle.mjs [--dir site/evo] [--out docs/perf/bundle.json]
import { readFile, readdir, stat, writeFile, mkdir } from 'node:fs/promises'
import { brotliCompressSync, gzipSync, constants } from 'node:zlib'
import { dirname, join, relative, sep } from 'node:path'

const option = (name, fallback) => { const index = process.argv.indexOf(name); return index < 0 ? fallback : process.argv[index + 1] }
const dir = option('--dir', 'site/evo')
const out = option('--out', null)

const sizes = async file => {
  const bytes = await readFile(file)
  // Precompressed payloads are served as stored.
  if (/\.(gz|br|png|jpe?g|webp|avif|woff2?)$/.test(file)) return { raw: bytes.byteLength, gzip: bytes.byteLength, brotli: bytes.byteLength }
  return {
    raw: bytes.byteLength,
    gzip: gzipSync(bytes, { level: 9 }).byteLength,
    brotli: brotliCompressSync(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }).byteLength,
  }
}

const files = []
for (const entry of await readdir(dir, { recursive: true })) {
  const path = join(dir, entry)
  if (!(await stat(path)).isFile()) continue
  files.push({ path: relative(dir, path).split(sep).join('/'), ...(await sizes(path)) })
}
files.sort((a, b) => b.raw - a.raw)

// First screen: the HTML, its scripts, stylesheets and module preloads, then the
// static imports of the entry chunk (Vite hoists them into modulepreload links).
const html = await readFile(join(dir, 'index.html'), 'utf8')
const firstScreen = new Set(['index.html'])
for (const [, path] of html.matchAll(/(?:src|href)="\/evo\/([^"]+\.(?:js|css))"/g)) firstScreen.add(path)
const byPath = new Map(files.map(file => [file.path, file]))
const first = [...firstScreen].map(path => byPath.get(path)).filter(Boolean)
const total = (list, key) => list.reduce((sum, file) => sum + file[key], 0)
const group = predicate => { const list = files.filter(predicate); return { files: list.length, raw: total(list, 'raw'), gzip: total(list, 'gzip'), brotli: total(list, 'brotli') } }

// Per lazily loaded entry (routes, map, tree, search): the chunks it adds to the
// first screen through its static imports, their gzip size and the
// application-data documents those chunks read (from the Vite manifest).
const manifest = JSON.parse(await readFile(join(dir, '.vite/manifest.json'), 'utf8'))
const closure = (key, seen = new Set()) => {
  if (seen.has(key)) return seen
  seen.add(key)
  for (const dependency of manifest[key].imports ?? []) closure(dependency, seen)
  return seen
}
const startup = closure('index.html')
const documentsOf = async file => [...(await readFile(join(dir, file), 'utf8')).matchAll(/\w\(`([\w~./-]+\.json)`\)|\w\("([\w~./-]+\.json)"\)/g)].map(match => match[1] ?? match[2])
const entryChunks = []
for (const [key, value] of Object.entries(manifest)) {
  if (!value.isDynamicEntry || /^src[\\/]i18n[\\/]|^node_modules[\\/]|^evo-hosted-data:/.test(key)) continue
  const chunks = [...closure(key)].filter(chunk => !startup.has(chunk)).map(chunk => manifest[chunk].file)
  const documents = [...new Set((await Promise.all(chunks.map(documentsOf))).flat())].sort()
  entryChunks.push({ entry: key, chunks: chunks.length, gzip: total(chunks.map(path => byPath.get(path)).filter(Boolean), 'gzip'), files: chunks, documents })
}
entryChunks.sort((a, b) => b.gzip - a.gzip)

const report = {
  directory: dir,
  totals: group(() => true),
  javascript: group(file => file.path.endsWith('.js')),
  css: group(file => file.path.endsWith('.css')),
  packs: group(file => file.path.startsWith('packs/')),
  firstScreen: { requests: first.length, raw: total(first, 'raw'), gzip: total(first, 'gzip'), brotli: total(first, 'brotli'), files: first.map(file => file.path) },
  largest: files.slice(0, 20),
  entries: files.filter(file => /^assets\/(index|vendor~index)[-~]/.test(file.path) || file.path.endsWith('.css')),
  allFiles: files.length,
  entryChunks,
}
if (out) {
  await mkdir(dirname(out), { recursive: true })
  // Per-file sizes are kept for scripts only; other files are summarized above.
  await writeFile(out, JSON.stringify({ ...report, scripts: files.filter(file => file.path.endsWith('.js')) }, null, 1) + '\n')
}
const kb = value => (value / 1024).toFixed(1).padStart(9)
console.log(`files ${report.allFiles}  total raw ${kb(report.totals.raw)} KiB  gzip ${kb(report.totals.gzip)} KiB  brotli ${kb(report.totals.brotli)} KiB`)
console.log(`javascript ${report.javascript.files} files  raw ${kb(report.javascript.raw)}  gzip ${kb(report.javascript.gzip)}  brotli ${kb(report.javascript.brotli)}`)
console.log(`first screen ${report.firstScreen.requests} requests  raw ${kb(report.firstScreen.raw)}  gzip ${kb(report.firstScreen.gzip)}  brotli ${kb(report.firstScreen.brotli)}`)
console.log('largest 20:')
for (const file of report.largest) console.log(`${kb(file.raw)} ${kb(file.gzip)} ${kb(file.brotli)}  ${file.path}`)
console.log('lazy entries: chunks and gzip added to the first screen, documents read:')
for (const entry of entryChunks) console.log(`${kb(entry.gzip)} ${String(entry.chunks).padStart(3)}  ${entry.entry}${entry.documents.length ? '  ' + entry.documents.join(' ') : ''}`)
export default report
