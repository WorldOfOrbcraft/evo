import { mkdir, copyFile, writeFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { build } from 'vite'
import release from '../hosted-data.json' with { type: 'json' }
import metadata from '../package.json' with { type: 'json' }

const output = 'site/evo'
await mkdir(output, { recursive: true })
await build({ mode: 'hosted', build: { outDir: output, emptyOutDir: true } })
for (const file of ['cache-lifecycle.js', 'favicon.svg', 'social-card.svg']) {
  await copyFile('public/' + file, output + '/' + file)
}
const commit = process.env.VERCEL_GIT_COMMIT_SHA || process.env.DEPLOYMENT_COMMIT_SHA || execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
await writeFile(output + '/release.json', JSON.stringify({ appVersion: metadata.version, datasetVersion: release.datasetVersion, deploymentCommitSha: commit, builtAt: new Date().toISOString() }))
await writeFile(output + '/deployment.json', JSON.stringify({ sourceCommit: commit, datasetVersion: release.datasetVersion, edition: 'full-web', dataRelease: release }))
