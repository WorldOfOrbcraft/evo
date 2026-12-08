// Static snapshot of the application-data documents, written into the hosted
// build at /evo/application-data-snapshot/. Neon stays the primary source of
// /evo/application-data/; the page reads the snapshot only when that request
// fails (database asleep, over quota or unreachable).
//
// Sources are the published release documents on the data origin, the same
// bytes database/load-application-data.mjs loads into Neon. Each is checked
// against the release manifest's SHA-256 and cached under .cache/ by dataset
// version, so repeat builds do not download them again. The catalogue
// documents (events, manifest, time scale) get the same projection the API
// applies, so both paths serve identical JSON.
//
// Every document also gets <path>.br, Brotli at quality 11, which the API sends
// as it is to clients that accept Brotli when it answers from the snapshot: the
// CDN's own compression is much weaker (navigation/atlas-ontology.json 56.0 kB on
// the wire instead of 34.6). Compressed bytes are cached under .cache/ by SHA-256.
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { brotliCompressSync, constants } from 'node:zlib'
import { dirname, join } from 'node:path'
import { applicationDataPaths, storedApplicationDataPaths } from './application-data-paths.mjs'
import { derivedDocuments } from './document-projections.mjs'
import { catalogueDocumentPaths, isCatalogueManifest, projectCatalogueDocument } from './catalogue-documents.mjs'

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')

async function cachedSource(release, path, cacheRoot) {
  const file = join(cacheRoot, release.datasetVersion, path)
  try { return await readFile(file) } catch {}
  const response = await fetch(`${release.origin}/application-data/${path}`)
  if (!response.ok) throw new Error(`application-data snapshot: ${path}: HTTP ${response.status}`)
  const bytes = Buffer.from(await response.arrayBuffer())
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, bytes)
  return bytes
}

async function brotli(body, digest, cacheRoot) {
  const file = join(cacheRoot, 'brotli-q11', digest + '.br')
  try { return await readFile(file) } catch {}
  const compressed = brotliCompressSync(body, { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_SIZE_HINT]: body.byteLength } })
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, compressed)
  return compressed
}

export async function writeApplicationDataSnapshot({ root = process.cwd(), output, release, cacheRoot = join(root, '.cache/application-data') }) {
  const paths = await applicationDataPaths(root)
  const sources = new Map()
  for (const path of await storedApplicationDataPaths(root)) if (path !== 'time-scale.json') sources.set(path, await cachedSource(release, path, cacheRoot))
  const checksums = JSON.parse(sources.get('manifest.json')).checksums ?? {}
  for (const [path, bytes] of sources) {
    const expected = checksums['data/' + path]
    if (expected && expected !== sha256(bytes)) throw new Error(`application-data snapshot: ${path} differs from the release manifest`)
  }
  const row = path => ({ sha256: sha256(sources.get(path)), value: JSON.parse(sources.get(path)) })
  const documents = {}
  let bytesWritten = 0
  for (const path of paths) {
    let body, digest
    const derived = derivedDocuments.get(path)
    if (derived) {
      body = Buffer.from(JSON.stringify(derived.project(...derived.sources.map(source => JSON.parse(sources.get(source)))))); digest = sha256(body)
    } else if (catalogueDocumentPaths.has(path)) {
      const projected = path === 'time-scale.json' ? projectCatalogueDocument(path)
        : projectCatalogueDocument(path, row(path), isCatalogueManifest(path) ? row('events.json') : undefined)
      body = Buffer.from(projected.json); digest = projected.sha256
    } else {
      body = sources.get(path); digest = sha256(body)
    }
    const target = join(output, path)
    await mkdir(dirname(target), { recursive: true })
    await writeFile(target, body)
    await writeFile(target + '.br', await brotli(body, digest, cacheRoot))
    documents[path] = { sha256: digest, bytes: body.byteLength }
    bytesWritten += body.byteLength
  }
  const index = { datasetVersion: release.datasetVersion, origin: release.origin, documents }
  await writeFile(join(output, 'index.json'), JSON.stringify(index))
  console.log(`Application-data snapshot · ${paths.length} documents · ${(bytesWritten / 1048576).toFixed(1)} MiB`)
  return index
}
