// Serve the hosted build's scripts and stylesheets compressed at Brotli quality 11.
// Run after build-hosted-app.mjs, as Vercel's build command does (vercel.json).
//
// The CDN compresses static files itself, at a level that makes these files larger
// in Brotli than in its own gzip: the first screen and the map's chunks transfer
// 192 kB where quality 11 gives 161 kB, about 0.15 s on a throttled phone (round 13
// in docs/performance.md). Vercel does not serve precompressed copies on its own,
// and a rewrite does not apply where a file exists, so the files move out of
// assets/: assets-br/ holds each one at quality 11 and assets-identity/ holds it as
// built, both under its own name. vercel.json rewrites /evo/assets/<file> to the
// first for clients that accept Brotli (with Content-Encoding: br) and to the second
// for the rest, which the CDN compresses as before.
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { brotliCompressSync, brotliDecompressSync, constants } from 'node:zlib'

const root = process.argv[2] ?? 'site/evo'
const source = root + '/assets'
const files = await readdir(source)
if (!files.length || files.some(file => !/\.(?:js|css)$/.test(file))) throw new Error(`precompress: assets/ holds files other than scripts and stylesheets: ${files.filter(file => !/\.(?:js|css)$/.test(file)).join(', ')}`)
for (const dir of ['assets-br', 'assets-identity']) { await rm(`${root}/${dir}`, { recursive: true, force: true }); await mkdir(`${root}/${dir}`) }
let before = 0, after = 0
for (const file of files) {
  const bytes = await readFile(`${source}/${file}`)
  const encoded = brotliCompressSync(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_SIZE_HINT]: bytes.length } })
  if (!brotliDecompressSync(encoded).equals(bytes)) throw new Error(`precompress: ${file} does not round-trip`)
  await writeFile(`${root}/assets-br/${file}`, encoded)
  await rename(`${source}/${file}`, `${root}/assets-identity/${file}`)
  before += bytes.length; after += encoded.length
}
await rm(source, { recursive: true })
console.log(`Precompressed ${files.length} scripts and stylesheets · ${before} → ${after} bytes`)
