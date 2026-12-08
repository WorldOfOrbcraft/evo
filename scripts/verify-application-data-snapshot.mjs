// Compare the built snapshot with what a deployment's API serves: every
// document must decode to the same bytes.
//   node scripts/verify-application-data-snapshot.mjs [--base https://evo-lovat.vercel.app] [--dir site/evo/application-data-snapshot]
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

const option = (name, fallback) => { const index = process.argv.indexOf(name); return index < 0 ? fallback : process.argv[index + 1] }
const base = option('--base', 'https://evo-lovat.vercel.app').replace(/\/$/, '')
const dir = option('--dir', 'site/evo/application-data-snapshot')
const index = JSON.parse(await readFile(join(dir, 'index.json'), 'utf8'))
let failures = 0
for (const [path, { sha256 }] of Object.entries(index.documents)) {
  const response = await fetch(`${base}/evo/application-data/${path}`)
  const served = createHash('sha256').update(Buffer.from(await response.arrayBuffer())).digest('hex')
  const local = createHash('sha256').update(await readFile(join(dir, path))).digest('hex')
  const ok = response.ok && served === local && local === sha256
  if (!ok) failures++
  console.log(`${ok ? 'same' : 'DIFF'} ${response.status} ${path}`)
}
console.log(failures ? `${failures} documents differ` : `all ${Object.keys(index.documents).length} documents match ${base}`)
if (failures) process.exitCode = 1
