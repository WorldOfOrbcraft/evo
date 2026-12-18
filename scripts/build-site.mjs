import './require-local-data.mjs'
import { writeExternalLinks } from './external-links.mjs'
import { rm } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { rootDir } from './data-lib.mjs'
import { writeEvoContentPacks } from './content-packs.mjs'

// Package scripts run through Bun: the running Bun when this script is under Bun, else `bun` from PATH.
const bun = process.versions.bun ? process.execPath : process.platform === 'win32' ? 'bun.exe' : 'bun'

function run(args) {
  const result = spawnSync(bun, args, { cwd: rootDir, stdio: 'inherit' })
  if (result.error) throw result.error
  if (result.status !== 0) process.exit(result.status ?? 1)
}

run(['run', 'release:metadata'])
{
  const result = spawnSync(process.execPath, ['scripts/check-wikipedia-links.mjs'], { cwd: rootDir, stdio: 'inherit' })
  if (result.status !== 0) process.exit(result.status ?? 1)
}
run(['run', 'data:stage'])
run(['run', 'typecheck'])
run(['x', 'vite', 'build'])
// Vite copied the legacy public files. Keep only the generated links in this build.
await rm('dist/catalogue-wikipedia', { recursive: true, force: true })
await rm('dist/wikipedia-reading', { recursive: true, force: true })
await writeExternalLinks('dist')
await writeEvoContentPacks('dist/packs')
{
  const result = spawnSync(process.execPath, ['scripts/build-col-higher-search.mjs', '--out', 'dist/higher-search'], { cwd: rootDir, stdio: 'inherit' })
  if (result.status !== 0) process.exit(result.status ?? 1)
}
run(['run', 'static:generate'])
{
  const result = spawnSync(process.execPath, ['scripts/retire-node-pages.mjs'], { cwd: rootDir, stdio: 'inherit' })
  if (result.status !== 0) process.exit(result.status ?? 1)
}
{
  const result = spawnSync(process.execPath, ['scripts/apply-publication-scope.mjs'], { cwd: rootDir, stdio: 'inherit' })
  if (result.status !== 0) process.exit(result.status ?? 1)
}

console.log('Site build completed.')
