// Parse every server, config and build script the deployment runs, so a
// syntax error fails `npm run check` before a deploy instead of at runtime.
//
//   node scripts/check-syntax.mjs
import { execFileSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'

const list = (dir, test = name => /\.(mjs|js)$/.test(name)) => readdirSync(dir).filter(test).map(name => join(dir, name))
const files = [
  ...list('api'), ...list('config'), ...list('database'), ...list('scripts/perf'),
  ...list('scripts', name => /^(build-(hosted|site|release)|check|application-data|hosted-application-data|document-projections|content-packs|catalogue-documents|verify-application-data|check-syntax|validate-platform)/.test(name)),
]
let failed = 0
for (const file of files) {
  try { execFileSync(process.execPath, ['--check', file], { stdio: ['ignore', 'ignore', 'pipe'] }) } catch (error) {
    failed++
    console.error(`${file}\n${error.stderr}`)
  }
}
console.log(`${files.length - failed}/${files.length} scripts parse`)
if (failed) process.exitCode = 1
