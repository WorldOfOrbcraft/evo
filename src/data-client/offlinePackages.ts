import { mapBounded } from '@dajiaohuang/orbcraft/data/concurrency'
import { cacheVerified, pruneCacheStorage } from '@dajiaohuang/orbcraft/data/persistent'
import { isSha256Hex, safeRelativePath, verifyResponse } from '@dajiaohuang/orbcraft/data/verified'
import { RUNTIME_FILE_MAX_BYTES } from './runtimeQueries'
import { BOOTSTRAP_CACHE, clearRuntimeMemoryCache, loadCatalogueManifest, loadCatalogueResourcePackManifest, loadCurrentManifest, loadCurrentReleaseFiles, loadPackageManifest, loadPackageRegistry, runtimeDataUrl } from './staticDataClient'
import type { RuntimeFile, RuntimeReleaseFile } from './types'

// Versioned Cache Storage names, shared with public/cache-lifecycle.js and vite.config.ts.
const OFFLINE_CACHE_PREFIX = 'evo-explicit-offline-packages-'
const RUNTIME_CACHE_PREFIX = 'evo-runtime-data-'

function nomenclatureFiles(collection: import('./types').RuntimePackageNomenclatureCollection) {
  return [
    ...('files' in collection ? collection.files : (collection.file ? [collection.file] : [])),
    ...('upstreamOnlyFiles' in collection ? collection.upstreamOnlyFiles : []),
  ]
}

export interface CompleteAtlasOfflinePlan {
  datasetVersion: string
  fileCount: number
  totalBytes: number
}

export interface OfflineDownloadProgress extends CompleteAtlasOfflinePlan {
  completedFiles: number
  completedBytes: number
}

/** Returns an unread response to store; the one passed in is consumed. */
async function verifyOfflineResponse(response: Response, file: RuntimeFile, signal?: AbortSignal): Promise<Response> {
  if (!response.ok) throw new Error(`Unable to save ${file.url} (${response.status})`)
  if (!file.sha256) return response
  // Gzip bodies are checked against bytes and sha256, plain bodies against sourceBytes and sourceSha256.
  const verified = await verifyResponse(response, file, {
    maximumBytes: RUNTIME_FILE_MAX_BYTES, signal,
    createError: () => new Error(`Offline checksum or size mismatch for ${file.url}`),
  })
  return verified.response
}

// A stored copy that fails verification is replaced; a download is stored only after it passed.
async function cacheFile(cache: Cache, file: RuntimeFile, signal?: AbortSignal): Promise<void> {
  await cacheVerified(cache, runtimeDataUrl(file.url), {
    signal,
    init: { cache: 'reload' },
    verify: (response, verifySignal) => verifyOfflineResponse(response, file, verifySignal),
    // Report a failed download with the release-relative path, as before.
    fetch: async (input, init) => {
      const response = await fetch(input, init)
      if (!response.ok) {
        await response.body?.cancel().catch(() => undefined)
        throw new Error(`Unable to save ${file.url} (${response.status})`)
      }
      return response
    },
  })
}

async function cacheFiles(cacheName: string, files: RuntimeFile[], onProgress?: (completed: number, total: number) => void): Promise<void> {
  if (!('caches' in window)) throw new Error('Offline package storage is unavailable in this browser')
  const cache = await caches.open(cacheName)
  let completed = 0
  const unique = [...new Map(files.map(file => [file.url, file])).values()]
  // As for the complete atlas: siblings stop before a failure is reported, so no
  // background writes or progress continue after a rejected download.
  await mapBounded(unique, 4, async (file, _index, signal) => {
    await cacheFile(cache, file, signal)
    signal.throwIfAborted()
    completed += 1
    onProgress?.(completed, unique.length)
  }, undefined, { waitForRunning: true })
}

export async function savePackageOffline(packageId: string, onProgress?: (completed: number, total: number) => void): Promise<void> {
  const current = await loadCurrentManifest()
  const manifest = await loadPackageManifest(packageId)
  const manifestFile = current.packages.manifests[packageId]
  if (!manifestFile) throw new Error(`Unknown runtime package: ${packageId}`)
  const files = [
    manifestFile,
    ...Object.values(manifest.files),
    ...(manifest.assets ?? []),
    ...(manifest.nomenclatureCollections ?? []).flatMap(nomenclatureFiles),
    ...manifest.occurrences,
  ]
  await cacheFiles(`${OFFLINE_CACHE_PREFIX}${current.datasetVersion}`, files, onProgress)
}

export async function saveAllPackagesOffline(onProgress?: (completed: number, total: number) => void): Promise<void> {
  const registry = await loadPackageRegistry()
  const manifests = await Promise.all(registry.packages.map((entry) => loadPackageManifest(entry.id)))
  const current = await loadCurrentManifest()
  const files = manifests.flatMap((manifest) => [
    current.packages.manifests[manifest.packageId],
    ...Object.values(manifest.files),
    ...(manifest.assets ?? []),
    ...(manifest.nomenclatureCollections ?? []).flatMap(nomenclatureFiles),
    ...manifest.occurrences,
  ])
  await cacheFiles(`${OFFLINE_CACHE_PREFIX}${current.datasetVersion}`, files, onProgress)
}

export async function saveCatalogueResourcePackOffline(packageId: string, onProgress?: (completed: number, total: number) => void): Promise<void> {
  const current = await loadCurrentManifest()
  const catalogue = await loadCatalogueManifest()
  const manifest = await loadCatalogueResourcePackManifest(packageId)
  const manifestFile = catalogue.resourcePacks.manifests[packageId]
  const files = [
    current.catalogue.manifest,
    catalogue.resourcePacks.sharedSources,
    manifestFile,
    ...manifest.files,
    ...(manifest.extensions ?? []).flatMap((extension) => [
      ...extension.files,
      ...('upstreamOnlyFiles' in extension ? extension.upstreamOnlyFiles : []),
    ]),
  ]
  await cacheFiles(`${OFFLINE_CACHE_PREFIX}${current.datasetVersion}`, files, onProgress)
}

async function completeAtlasFiles(): Promise<{ plan: CompleteAtlasOfflinePlan; files: RuntimeReleaseFile[] }> {
  const current = await loadCurrentManifest()
  const inventory = await loadCurrentReleaseFiles()
  const seen = new Set<string>()
  if (inventory.datasetVersion !== current.datasetVersion || !Array.isArray(inventory.files)) throw new Error('Offline inventory mixes dataset versions')
  for (const file of inventory.files) {
    if (!file || !safeRelativePath(file.url, current.releaseBase) || seen.has(file.url)
      || !Number.isSafeInteger(file.bytes) || file.bytes < 0 || !isSha256Hex(file.sha256)) throw new Error('Offline inventory contains an invalid or duplicate release file')
    seen.add(file.url)
  }
  const files = inventory.files.filter((file) => !file.url.includes('/downloads/'))
  return {
    plan: {
      datasetVersion: current.datasetVersion,
      fileCount: files.length,
      totalBytes: files.reduce((sum, file) => sum + file.bytes, 0),
    },
    files,
  }
}

export async function getCompleteAtlasOfflinePlan(): Promise<CompleteAtlasOfflinePlan> {
  return (await completeAtlasFiles()).plan
}

export async function saveCompleteAtlasOffline(
  onProgress?: (progress: OfflineDownloadProgress) => void,
): Promise<CompleteAtlasOfflinePlan> {
  if (!('caches' in window)) throw new Error('Offline package storage is unavailable in this browser')
  await navigator.storage?.persist?.().catch(() => false)
  const { plan, files } = await completeAtlasFiles()
  const cache = await caches.open(`${OFFLINE_CACHE_PREFIX}${plan.datasetVersion}`)
  const bootstrap = new Map<string, Response>()
  for (const relativeUrl of ['current.json', 'releases.json', `releases/${plan.datasetVersion}/release-files.json`]) {
    const url = runtimeDataUrl(relativeUrl)
    const response = await fetch(url, { cache: 'no-store' })
    if (!response.ok) throw new Error(`Unable to save ${url} (${response.status})`)
    const value = await response.clone().json() as { datasetVersion?: string; releaseBase?: string; releases?: Array<{ datasetVersion: string }> }
    if (relativeUrl === 'releases.json'
      ? !value.releases?.some(release => release.datasetVersion === plan.datasetVersion)
      : value.datasetVersion !== plan.datasetVersion) throw new Error('Offline bootstrap changed during download; retry with the current release')
    bootstrap.set(url, response)
  }
  let completedFiles = 0
  let completedBytes = 0
  // Wait for siblings to stop before reporting failure; no background writes or
  // progress may continue after a rejected download.
  await mapBounded(files, 4, async (file, _index, signal) => {
    await cacheFile(cache, file, signal)
    signal.throwIfAborted()
    completedFiles += 1
    completedBytes += file.bytes
    onProgress?.({ ...plan, completedFiles, completedBytes })
  }, undefined, { waitForRunning: true })
  // Publish startup pointers only after the advertised content was verified.
  // Match the service worker's stable bootstrap cache. Retained package caches
  // can contain older pointers and must not shadow the newly verified release.
  const bootstrapCache = await caches.open(BOOTSTRAP_CACHE)
  for (const [url, response] of [...bootstrap.entries()].reverse()) await bootstrapCache.put(url, response)
  return plan
}

export async function clearOfflinePackages(): Promise<void> {
  await pruneCacheStorage([OFFLINE_CACHE_PREFIX, RUNTIME_CACHE_PREFIX])
  // Clears the runtime cache group: every in-memory runtime cache and the worker's indexes.
  clearRuntimeMemoryCache()
}
