import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { rootDir } from './data-lib.mjs'
import { pathToFileURL } from 'node:url'
import { reportTaskMetrics } from './bundle-task-metrics.mjs'

export function checkWebArtifact(dist = join(rootDir, 'dist')) {
  const failures = []
  if (!existsSync(dist)) {
    console.error('Web artifact check failed: dist does not exist; run npm run build first.')
    return false
  }

  function filesBelow(directory) {
    return readdirSync(directory).flatMap((name) => {
      const path = join(directory, name)
      return statSync(path).isDirectory() ? filesBelow(path) : [path]
    })
  }

  reportTaskMetrics(dist)
  const files = filesBelow(dist)
  const current = JSON.parse(readFileSync(join(dist, 'data/current.json'), 'utf8'))
  const releaseRoot = join(dist, 'data', ...current.releaseBase.split('/').filter(Boolean))
  const size = (paths) => paths.reduce((sum, path) => sum + statSync(path).size, 0)
  const relativePath = (path) => relative(dist, path).replaceAll('\\', '/')
  const mib = 1024 * 1024
  const totalBytes = size(files)

  const shards = files.filter((path) => /[/\\](occurrences|maps|catalogue|packages|pbdb)[/\\].+\.(json|jsonl|ndjson)\.gz$/.test(path))

  const observationShards = files.filter((path) => path.startsWith(join(releaseRoot, 'maps', 'observations')) && path.endsWith('.json.gz'))
  const observationShardSet = new Set(observationShards)
  const mapFrames = files.filter((path) => path.startsWith(join(releaseRoot, 'maps')) && path.endsWith('.json.gz') && !observationShardSet.has(path))
  const mapFrameBytes = size(mapFrames)
  const observationBytes = size(observationShards)

  const coreFiles = files.filter((path) => path.startsWith(join(releaseRoot, 'core')))
  const coreBytes = size(coreFiles)

  const packagesRoot = join(releaseRoot, 'packages')
  const packageIds = existsSync(packagesRoot) ? readdirSync(packagesRoot) : []
  let webQueryableNomenclatureBytes = 0
  for (const packageId of packageIds) {
    const packageRoot = join(packagesRoot, packageId)
    const allPackageFiles = filesBelow(packageRoot)

    const manifestPath = join(packageRoot, 'manifest.json')
    if (!existsSync(manifestPath)) {
      failures.push(`${packageId} package manifest is missing`)
      continue
    }
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    const publishedNomenclatureRows = new Set((manifest.nomenclatureCollections ?? [])
      .flatMap((collection) => [...(collection.files ?? []), ...(collection.upstreamOnlyFiles ?? [])])
      .filter((file) => /\.(jsonl|ndjson)\.gz$/.test(file.url ?? ''))
      .map((file) => `data/${file.url}`))
    const rowFiles = allPackageFiles.filter((path) => /\.(jsonl|ndjson)\.gz$/.test(path))
    const rowPaths = new Set(rowFiles.map(relativePath))
    for (const path of rowFiles) {
      if (!publishedNomenclatureRows.has(relativePath(path))) {
        failures.push(`${packageId} publishes an undeclared nomenclature row shard: ${relativePath(path)}`)
      }
    }
    for (const url of publishedNomenclatureRows) {
      if (!rowPaths.has(url)) failures.push(`${packageId} declares a missing nomenclature row shard: ${url}`)
    }
    const rowBytes = size(rowFiles)
    webQueryableNomenclatureBytes += rowBytes
  }

  const swPath = join(dist, 'sw.js')
  if (!existsSync(swPath)) {
    failures.push('service worker is missing')
  } else {
    const serviceWorker = readFileSync(swPath, 'utf8')
    const fossilChunksPrecached = ['cambrian', 'ordovician', 'silurian', 'devonian', 'carboniferous', 'permian', 'triassic', 'jurassic', 'cretaceous', 'paleogene', 'neogene', 'quaternary']
      .filter((name) => new RegExp(`assets/${name}-[^"']+\\.js`).test(serviceWorker))
    if (fossilChunksPrecached.length) failures.push(`service worker precaches lazy fossil chunks: ${fossilChunksPrecached.join(', ')}`)
    if (!serviceWorker.includes('cache-lifecycle.js') || !existsSync(join(dist, 'cache-lifecycle.js'))) failures.push('service worker cache lifecycle hook is missing')
    else {
      const lifecycle = readFileSync(join(dist, 'cache-lifecycle.js'), 'utf8')
      if (!lifecycle.includes('evo-runtime-data-') || !lifecycle.includes("addEventListener('activate'")) failures.push('service worker does not clean stale versioned runtime caches on activate')
    }
    if (/data\/(?:releases\/[^/]+\/)?(packages|occurrences|maps|catalogue|pbdb|downloads)\//.test(serviceWorker)) failures.push('service worker precaches package, occurrence, map, catalogue, PBDB or download data')
  }

  const runtimeFiles = files.filter((path) => path.startsWith(releaseRoot) && !relativePath(path).endsWith('build-metrics.json'))
  const checksumGroups = new Map()
  for (const path of runtimeFiles) {
    const checksum = createHash('sha256').update(readFileSync(path)).digest('hex')
    if (!checksumGroups.has(checksum)) checksumGroups.set(checksum, [])
    checksumGroups.get(checksum).push(relativePath(path))
  }
  for (const group of checksumGroups.values()) if (group.length > 1) failures.push(`duplicate runtime content: ${group.join(', ')}`)

  const staticPageRoots = ['taxa', 'events', 'stories', 'intervals', 'formations', 'localities', 'traits', 'references', 'media', 'datasets', 'methods', 'zh']
  const staticPageFiles = files.filter((path) => {
    const pathFromDist = relativePath(path)
    return pathFromDist.endsWith('.html') && staticPageRoots.some((rootName) => pathFromDist.startsWith(`${rootName}/`))
  })
  const staticPageBytes = size(staticPageFiles)
  if (failures.length) {
    console.error(`Web artifact check failed with ${failures.length} issue(s):`)
    for (const failure of failures) console.error(`- ${failure}`)
    return false
  } else {
    console.log(`Web artifact check passed: ${(totalBytes / 1024 / 1024).toFixed(2)} MiB total, ${(mapFrameBytes / 1024 / 1024).toFixed(2)} MiB geometry frames, ${(observationBytes / 1024 / 1024).toFixed(2)} MiB CAO observations, ${(coreBytes / 1024).toFixed(1)} KiB core, ${(webQueryableNomenclatureBytes / mib).toFixed(2)} MiB web-queryable nomenclature rows, ${(staticPageBytes / mib).toFixed(2)} MiB static pages, ${shards.length} data shards, ${packageIds.length} packages.`)
  }

  return true
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!checkWebArtifact()) process.exitCode = 1
}
