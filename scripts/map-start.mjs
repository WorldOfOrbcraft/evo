// The map's start document (/evo/map-start.json): what the home map's first frame needs
// from the release's map manifest, so that its layers are requested as soon as the page
// knows the release instead of after the whole manifest (895 kB, about 206 kB on the
// wire, 1.4 s on the slow-4G profile). It is a projection of the release's bytes, not a
// change to them: the manifest is checked against the SHA-256 that the release's
// current.json names, the document carries that SHA-256, and the page uses it only when
// the current.json it reads names the same one and only at the age it was made for.
//
// Per layer it keeps the manifest's own frame entries (url, SHA-256 and the rest, as
// they are) for the frame nearest to the start age and its neighbours, which resolve that
// age exactly as the whole list does; the build checks this for every layer.
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { nearestIndex } from '@dajiaohuang/orbcraft/data/shards'

// The timeline's start age (src/store/timelineSlice.ts, currentAge). If that changes and
// this does not, the page finds no match and waits for the whole manifest as before.
export const MAP_START_AGE_MA = 66

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')

async function cached(file, url) {
  try { return await readFile(file) } catch {}
  const response = await fetch(url)
  if (!response.ok) throw new Error(`map start: ${url}: HTTP ${response.status}`)
  const bytes = Buffer.from(await response.arrayBuffer())
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, bytes)
  return bytes
}

export function mapStartDocument(manifest, manifestSha256, ageMa = MAP_START_AGE_MA) {
  const { youngest, oldest } = manifest.ageRangeMa
  if (!(ageMa >= youngest && ageMa <= oldest)) throw new Error(`map start: ${ageMa} Ma lies outside the manifest's range`)
  const layers = {}
  for (const [id, layer] of Object.entries(manifest.layers)) {
    const ages = layer.frames.map(frame => frame.ageMa)
    const index = nearestIndex(ages, ageMa)
    const frames = layer.frames.slice(Math.max(0, index - 1), index + 2)
    if (frames[nearestIndex(frames.map(frame => frame.ageMa), ageMa)] !== layer.frames[index]) throw new Error(`map start: ${id} resolves ${ageMa} Ma differently`)
    layers[id] = { role: layer.role, cadenceBands: layer.cadenceBands, frames }
  }
  return { schemaVersion: manifest.schemaVersion, version: manifest.version, manifestSha256, ageMa,
    source: manifest.source, ageRangeMa: manifest.ageRangeMa, selectionPolicy: manifest.selectionPolicy, layers }
}

/** Writes the start document; returns its summary, or null (with a note) when the data origin serves another release. */
export async function writeMapStart({ output, release, cacheRoot = '.cache/map-start' }) {
  const current = JSON.parse(await (await fetch(`${release.origin}/data/current.json`)).text())
  if (current.datasetVersion !== release.datasetVersion) {
    console.warn(`map start: the data origin serves ${current.datasetVersion}, not ${release.datasetVersion}; no start document`)
    return null
  }
  const file = current.maps.manifest
  const bytes = await cached(join(cacheRoot, release.datasetVersion, 'maps-manifest.json'), `${release.origin}/data/${file.url}`)
  if (sha256(bytes) !== file.sha256 || bytes.byteLength !== file.bytes) throw new Error('map start: the map manifest differs from current.json')
  const body = JSON.stringify(mapStartDocument(JSON.parse(bytes), file.sha256))
  await writeFile(output, body)
  return { url: '/evo/map-start.json', manifestSha256: file.sha256, ageMa: MAP_START_AGE_MA, bytes: Buffer.byteLength(body) }
}
