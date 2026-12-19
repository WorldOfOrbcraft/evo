// Fetches what scripts/paleo-relief-export.test.mjs reads from a shipped release: the maps manifest and the 100 Ma
// PaleoDEM preview grid (about 0.3 MB), from the hosted data origin in hosted-data.json, into
// .local/paleo-test-data/<datasetVersion>/maps (git-ignored). The grid is checked against the SHA-256 the manifest names.
//
//   bun scripts/fetch-paleo-test-grid.mjs
import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import release from '../hosted-data.json' with { type: 'json' }

const root = join('.local', 'paleo-test-data', release.datasetVersion, 'maps')
const get = async path => {
  const response = await fetch(`${release.origin}/data/releases/${release.datasetVersion}/maps/${path}`)
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`)
  return Buffer.from(await response.arrayBuffer())
}
const save = async (path, bytes) => { const file = join(root, path); await mkdir(dirname(file), { recursive: true }); await writeFile(file, bytes) }

const manifestBytes = await get('manifest.json')
const frame = JSON.parse(manifestBytes.toString('utf8')).paleotopography.frames.find(candidate => candidate.archiveNominalAgeMa === 100)
const gridPath = frame.grid.url.replace(/^.*?maps\//, '')
const grid = await get(gridPath)
const sha256 = createHash('sha256').update(grid).digest('hex')
if (sha256 !== frame.grid.sha256) throw new Error(`${gridPath}: SHA-256 ${sha256} is not the manifest's ${frame.grid.sha256}`)
await save('manifest.json', manifestBytes)
await save(gridPath, grid)
console.log(`${root}: manifest.json and ${gridPath} (${grid.length} B)`)
