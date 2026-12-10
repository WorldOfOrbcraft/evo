import { access, mkdir, copyFile, readFile, writeFile, cp } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { build } from 'vite'
import release from '../hosted-data.json' with { type: 'json' }
import metadata from '../package.json' with { type: 'json' }
import { writeEvoContentPacks } from './content-packs.mjs'
import { writeApplicationDataSnapshot } from './application-data-snapshot.mjs'
import { writeMapStart } from './map-start.mjs'

// The hosted site reads the full catalogue tree from the same-origin Neon-backed API.
process.env.VITE_EVO_API_BASE_URL ??= '/api'
const output = 'site/evo'
await mkdir(output, { recursive: true })
await build({ mode: 'hosted', build: { outDir: output, emptyOutDir: true } })
const html = await readFile(output + '/index.html', 'utf8')
for (const [, asset] of html.matchAll(/(?:src|href)="\/evo\/(assets\/[^"]+)"/g)) {
  if (!/^assets\/[\w.~%-]+$/.test(asset)) throw new Error(`Unexpected entry asset path: ${asset}`)
  await access(output + '/' + asset)
}
for (const file of ['cache-lifecycle.js', 'favicon.svg', 'social-card.svg']) {
  await copyFile('public/' + file, output + '/' + file)
}
const commit = process.env.VERCEL_GIT_COMMIT_SHA || process.env.DEPLOYMENT_COMMIT_SHA || execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
// The build time is the commit time (or SOURCE_DATE_EPOCH) so a rebuild of one commit is byte-identical.
const commitTime = () => { try { return execFileSync('git', ['show', '-s', '--format=%cI', commit], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() } catch { return null } }
const builtAt = process.env.BUILD_TIMESTAMP || (process.env.SOURCE_DATE_EPOCH ? new Date(Number(process.env.SOURCE_DATE_EPOCH) * 1000).toISOString() : null) || commitTime()
await writeFile(output + '/release.json', JSON.stringify({ appVersion: metadata.version, datasetVersion: release.datasetVersion, deploymentCommitSha: commit, builtAt, workflowRunId: null }))
const contentPacks = await writeEvoContentPacks(output + '/packs')
const snapshot = await writeApplicationDataSnapshot({ output: output + '/application-data-snapshot', release })
const mapStart = await writeMapStart({ output: output + '/map-start.json', release })
await writeFile(output + '/deployment.json', JSON.stringify({ sourceCommit: commit, datasetVersion: release.datasetVersion, edition: 'full-web', dataRelease: release, contentPacks,
  applicationDataSnapshot: { url: '/evo/application-data-snapshot/index.json', documents: Object.keys(snapshot.documents).length }, mapStart }))

await cp('public/node-supplements', output + '/node-supplements', { recursive: true })
await cp('public/catalogue-wikipedia', output + '/catalogue-wikipedia', { recursive: true })

await cp('public/wikipedia-reading', output + '/wikipedia-reading', { recursive: true })
