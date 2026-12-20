// One command for every repository check: `bun run check`.
//
//   typecheck     tsc -b (strict, both projects)
//   scripts       node --check over server, config and build scripts
//   relief        PaleoDEM grid windows, source/selection metadata and SVG export
//   tree-search   name search over a tree (scientific, common and Chinese names, paths)
//   tree-turnover clades present, first and last appearing at an age (Orbcraft time index), clock steps
//   content-packs Orbcraft content-pack validation and Evo evidence rules
//   build         the hosted build (site/evo), content packs and snapshot
//   perf          size report of the build (scripts/perf/check.mjs; prints, no budgets)
//
//   bun scripts/check.mjs [--skip build,perf]
import { execFileSync } from 'node:child_process'

const skip = new Set((process.argv[process.argv.indexOf('--skip') + 1] ?? '').split(','))
const steps = [
  ['typecheck', ['node_modules/typescript/bin/tsc', '-b', '--pretty', 'false']],
  ['scripts', ['scripts/check-syntax.mjs']],
  ['relief', process.versions.bun ? ['test', './scripts/paleo-relief-export.test.mjs'] : ['--test', 'scripts/paleo-relief-export.test.mjs']],
  ['tree-search', process.versions.bun ? ['test', './scripts/tree-search.test.mjs'] : ['--test', 'scripts/tree-search.test.mjs']],
  ['tree-turnover', process.versions.bun ? ['test', './scripts/tree-turnover.test.mjs'] : ['--test', 'scripts/tree-turnover.test.mjs']],
  ['content-packs', ['scripts/validate-platform.mjs', 'content-packs']],
  ['build', ['scripts/build-hosted-app.mjs']],
  ['perf', ['scripts/perf/check.mjs']],
]
for (const [name, args] of steps) {
  if (process.argv.includes('--skip') && skip.has(name)) { console.log(`skip ${name}`); continue }
  const started = performance.now()
  try {
    execFileSync(process.execPath, args, { stdio: name === 'build' ? ['ignore', 'ignore', 'inherit'] : 'inherit' })
  } catch {
    console.error(`check failed at ${name}`)
    process.exit(1)
  }
  console.log(`ok   ${name} (${((performance.now() - started) / 1000).toFixed(1)} s)`)
}
