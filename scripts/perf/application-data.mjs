// Network and parse cost of every application-data document.
//
//   node scripts/perf/application-data.mjs [--base https://evo-lovat.vercel.app] [--out docs/perf/application-data.json] [--repeat]
//
// One request per document to `${base}/evo/application-data/<path>` with
// `accept-encoding: br, gzip`: status, encoding, wire and decoded bytes, time to
// first byte, total time, JSON parse time, Cache-Control and the CDN cache state.
// `--repeat` requests every document a second time to show the CDN-hit cost.
// Each first request may reach the database once; run it sparingly.
import { request } from 'node:https'
import { brotliDecompressSync, gunzipSync } from 'node:zlib'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { applicationDataPaths } from '../application-data-paths.mjs'

const option = (name, fallback) => { const index = process.argv.indexOf(name); return index < 0 ? fallback : process.argv[index + 1] }
const base = option('--base', 'https://evo-lovat.vercel.app').replace(/\/$/, '')
const prefix = option('--prefix', '/evo/application-data/')
const out = option('--out', null)
const repeat = process.argv.includes('--repeat')

function fetchRaw(url) {
  return new Promise((resolve, reject) => {
    const started = performance.now()
    let firstByte = null
    request(url, { headers: { 'accept-encoding': 'br, gzip' } }, response => {
      const chunks = []
      response.on('data', chunk => { firstByte ??= performance.now(); chunks.push(chunk) })
      response.on('end', () => resolve({ response, body: Buffer.concat(chunks), ttfb: (firstByte ?? performance.now()) - started, total: performance.now() - started }))
      response.on('error', reject)
    }).on('error', reject).end()
  })
}

async function measure(path) {
  const { response, body, ttfb, total } = await fetchRaw(base + prefix + path)
  const encoding = response.headers['content-encoding'] ?? 'identity'
  const decoded = encoding === 'br' ? brotliDecompressSync(body) : encoding === 'gzip' ? gunzipSync(body) : body
  let parseMs = null
  if (response.statusCode === 200) { const start = performance.now(); JSON.parse(decoded.toString('utf8')); parseMs = performance.now() - start }
  return { path, status: response.statusCode, encoding, wireBytes: body.byteLength, decodedBytes: decoded.byteLength,
    ttfbMs: Math.round(ttfb), totalMs: Math.round(total), parseMs: parseMs === null ? null : Number(parseMs.toFixed(1)),
    cacheControl: response.headers['cache-control'] ?? null, cdn: response.headers['x-vercel-cache'] ?? null }
}

const paths = await applicationDataPaths(process.cwd())
const first = [], second = []
for (const path of paths) first.push(await measure(path))
if (repeat) for (const path of paths) second.push(await measure(path))
const sum = (list, key) => list.reduce((total, item) => total + (item[key] ?? 0), 0)
const summary = list => ({ documents: list.length, failed: list.filter(item => item.status !== 200).length, wireBytes: sum(list, 'wireBytes'), decodedBytes: sum(list, 'decodedBytes'), totalMs: sum(list, 'totalMs'), parseMs: Number(sum(list, 'parseMs').toFixed(1)), slowestMs: Math.max(...list.map(item => item.totalMs)) })
for (const item of first) console.log(`${String(item.status).padEnd(4)} ${item.encoding.padEnd(8)} ${String(item.wireBytes).padStart(9)} ${String(item.decodedBytes).padStart(9)} ttfb ${String(item.ttfbMs).padStart(5)} total ${String(item.totalMs).padStart(5)} parse ${String(item.parseMs).padStart(6)} ${(item.cdn ?? '-').padEnd(6)} ${item.path}`)
console.log('first', JSON.stringify(summary(first)))
if (repeat) console.log('repeat', JSON.stringify(summary(second)))
if (out) {
  await mkdir(dirname(out), { recursive: true })
  await writeFile(out, JSON.stringify({ base, prefix, measuredAt: new Date().toISOString(), first: { summary: summary(first), documents: first }, ...(repeat ? { repeat: { summary: summary(second), documents: second } } : {}) }, null, 1) + '\n')
}
