// Imported first by the package.json entry points that read the local data/
// directory. That directory is published separately and is not part of this
// repository, so without it these tasks stop with one message instead of a
// stack trace from the first missing file.
//
// `--if-local-data` turns the stop into a successful skip. `predev` uses it:
// the development server falls back to hosted data (see vite.config.ts).
import { existsSync } from 'node:fs'
import { basename } from 'node:path'

if (!existsSync('data/manifest.json')) {
  const task = process.env.npm_lifecycle_event
    ? `npm run ${process.env.npm_lifecycle_event}`
    : basename(process.argv[1] ?? 'This task')
  if (process.argv.includes('--if-local-data')) {
    console.log(`[evo] ${task}: skipped, no local data/ directory; the application uses hosted data.`)
    process.exit(0)
  }
  console.error(`[evo] ${task} needs the local data/ directory, which is not in this checkout. Application data is published separately (see hosted-data.json); restore data/ locally to run this task, or use "npm run dev" and "npm run build:app", which read hosted data.`)
  process.exit(1)
}
