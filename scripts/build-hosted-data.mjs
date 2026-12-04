import './require-local-data.mjs'
import { cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { resolve, relative, dirname, sep, join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { applicationManifest } from './application-data.mjs'

const run = (...args) => execFileSync(process.execPath, args, { stdio: 'inherit' })
run('scripts/build-runtime-data.mjs', '--out', 'dist/data', '--profile', 'web-light')
for (const name of ['node-map', 'wikipedia']) await cp('public/' + name, 'dist/' + name, {recursive: true})
run('scripts/build-col-higher-search.mjs', '--out', 'dist/higher-search')
run('scripts/generate-static-pages.mjs', '--data-only')
run('scripts/retire-node-pages.mjs')
run('scripts/apply-publication-scope.mjs')

const root = resolve('data')
const inputs = new Set()
for (const source of await readdir('src', { recursive: true })) {
  if (!/\.[jt]sx?$/.test(source)) continue
  const file = join('src', source)
  const code = await readFile(file, 'utf8')
  for (const [, path] of code.matchAll(/['"](\.[^'"\n]+\.json)(?:\?raw)?['"]/g)) {
    const resolved = resolve(dirname(file), path)
    if (resolved.startsWith(root + sep)) inputs.add(relative(root, resolved))
  }
}
for (const path of inputs) {
  const target = join('dist/application-data', path)
  await mkdir(dirname(target), { recursive: true })
  await cp(join(root, path), target)
}
const summary = applicationManifest(JSON.parse(await readFile('data/manifest.json', 'utf8')))
await writeFile('dist/application-data/manifest-summary.json', JSON.stringify(summary))
