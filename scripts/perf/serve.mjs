// Serve the hosted build (site/evo) locally with the production routing that
// matters for measurement: /evo/* static files with brotli or gzip, the
// application-data documents from the build's snapshot (as the CDN would answer
// a cached request), /api/* and the remaining vercel.json rewrites proxied to
// production and the data origin (text compressed as the CDN compresses it).
//
//   node scripts/perf/serve.mjs [--port 4173] [--dir site] [--api https://evo-lovat.vercel.app]
import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { brotliCompressSync, gzipSync, constants } from 'node:zlib'
import { extname, join, normalize } from 'node:path'

const option = (name, fallback) => { const index = process.argv.indexOf(name); return index < 0 ? fallback : process.argv[index + 1] }
const port = Number(option('--port', '4173'))
const root = option('--dir', 'site')
const api = option('--api', 'https://evo-lovat.vercel.app')
const vercel = JSON.parse(await readFile('vercel.json', 'utf8'))
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm', '.png': 'image/png', '.gz': 'application/gzip', '.xml': 'application/xml' }
const compressed = new Map()

function rewrite(pathname) {
  if (pathname.startsWith('/evo/application-data/')) return { file: '/evo/application-data-snapshot/' + pathname.slice('/evo/application-data/'.length) }
  if (pathname.startsWith('/api/')) return { proxy: api + pathname }
  for (const { source, destination } of vercel.rewrites) {
    const prefix = source.split(':path*')[0]
    if (!destination.startsWith('http') || !pathname.startsWith(prefix)) continue
    if (source.includes(':path*')) return { proxy: destination.split(':path*')[0] + pathname.slice(prefix.length) }
    if (pathname === source) return { proxy: destination }
  }
  return { file: pathname }
}

async function sendFile(request, response, pathname) {
  let path = normalize(join(root, pathname))
  if (!path.startsWith(normalize(root))) { response.writeHead(403).end(); return }
  let info = await stat(path).catch(() => null)
  if (info?.isDirectory()) { path = join(path, 'index.html'); info = await stat(path).catch(() => null) }
  if (!info?.isFile()) { response.writeHead(404).end(); return }
  const type = TYPES[extname(path)] ?? 'application/octet-stream'
  const accept = request.headers['accept-encoding'] ?? ''
  const encoding = /\.(gz|png|wasm)$/.test(path) ? null : accept.includes('br') ? 'br' : accept.includes('gzip') ? 'gzip' : null
  const key = path + ':' + encoding + ':' + info.mtimeMs
  let body = compressed.get(key)
  if (!body) {
    const bytes = await readFile(path)
    // Scripts and stylesheets at quality 11, as the hosted build precompresses them
    // (scripts/precompress-assets.mjs); the rest at the CDN's level.
    const quality = pathname.startsWith('/evo/assets/') ? 11 : 5
    body = encoding === 'br' ? brotliCompressSync(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: quality } }) : encoding === 'gzip' ? gzipSync(bytes) : bytes
    compressed.set(key, body)
  }
  response.writeHead(200, { 'content-type': type, 'content-length': body.byteLength, ...(encoding ? { 'content-encoding': encoding } : {}),
    'cache-control': pathname.startsWith('/evo/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache' })
  response.end(body)
}

createServer(async (request, response) => {
  try {
    const url = new URL(request.url, 'http://localhost')
    if (url.pathname === '/') { response.writeHead(302, { location: '/evo/' }).end(); return }
    const target = rewrite(url.pathname)
    if (target.proxy) {
      const upstream = await fetch(target.proxy + url.search, { headers: { 'accept-encoding': 'identity' } })
      const type = upstream.headers.get('content-type') ?? 'application/octet-stream'
      let body = Buffer.from(await upstream.arrayBuffer())
      // Text is compressed as the CDN compresses it (production answers JSON with Brotli);
      // sending it uncompressed made the map's release manifests 4–7 times larger here.
      const accept = request.headers['accept-encoding'] ?? ''
      const encoding = /json|text|javascript|xml/.test(type) ? accept.includes('br') ? 'br' : accept.includes('gzip') ? 'gzip' : null : null
      if (encoding) body = encoding === 'br' ? brotliCompressSync(body, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }) : gzipSync(body)
      response.writeHead(upstream.status, { 'content-type': type, 'content-length': body.byteLength, ...(encoding ? { 'content-encoding': encoding } : {}) })
      response.end(body)
      return
    }
    await sendFile(request, response, target.file)
  } catch (error) {
    response.writeHead(500).end(String(error))
  }
}).listen(port, () => console.log(`Serving ${root} on http://localhost:${port}/evo/`))
