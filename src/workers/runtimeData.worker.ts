/// <reference lib="webworker" />

import { ByteCache, CacheGroup } from '@dajiaohuang/orbcraft/data/cache'
import { fetchVerified, parseVerifiedJson } from '@dajiaohuang/orbcraft/data/verified'
import { createRuntimeRowIndex, RUNTIME_FILE_MAX_BYTES, runtimeDataError, type RuntimeRowQuery } from '../data-client/runtimeQueries'

interface RuntimeWorkerRequest {
  id: number
  url: string
  sha256?: string
  sourceSha256?: string
  mediaType?: 'application/json' | 'application/x-ndjson'
  query?: RuntimeRowQuery
  cancel?: boolean
  clearIndexes?: boolean
}

// An input-size budget, not a claim about measured JS heap use.
const INDEX_SOURCE_BUDGET = 24 * 1024 * 1024
// Cleared when the page clears its runtime caches (the clearIndexes message).
const workerCaches = new CacheGroup('evo-runtime-worker')
const indexes = workerCaches.add('indexes', new ByteCache<{ query: ReturnType<typeof createRuntimeRowIndex>; weight: number }>(INDEX_SOURCE_BUDGET, entry => entry.weight, { maxEntries: 24 }))
const active = new Map<number, AbortController>()
workerCaches.onClear(() => {
  for (const controller of active.values()) controller.abort()
  active.clear()
})

async function loadJson(url: string, sha256: string | undefined, sourceSha256: string | undefined, mediaType: RuntimeWorkerRequest['mediaType'], signal: AbortSignal) {
  // A Cache Storage copy is read first; a copy that fails its checksum is evicted and refetched once.
  const jsonBytes = await fetchVerified({ url, sha256: sha256 || undefined, sourceSha256: sourceSha256 || undefined },
    { maximumBytes: RUNTIME_FILE_MAX_BYTES, cacheStorage: true, signal, createError: failure => runtimeDataError(failure, url) })
  signal.throwIfAborted()
  return { jsonBytes, data: parseVerifiedJson<unknown>(jsonBytes, mediaType) }
}

self.onmessage = async (event: MessageEvent<RuntimeWorkerRequest>) => {
  if (event.data.clearIndexes) {
    workerCaches.clear()
    return
  }
  const { id, url, sha256, sourceSha256, mediaType, query, cancel } = event.data
  if (cancel) { active.get(id)?.abort(); active.delete(id); return }
  const controller = new AbortController()
  active.set(id, controller)
  try {
    if (query) {
      // Concurrent queries of one file share a single download and index.
      const index = await indexes.get({ resource: url, version: `${sha256 ?? ''}#${sourceSha256 ?? ''}`, part: mediaType ?? '' }, async signal => {
        const { jsonBytes, data } = await loadJson(url, sha256, sourceSha256, mediaType, signal)
        if (!Array.isArray(data)) throw new Error('Runtime row query requires an array')
        return { query: createRuntimeRowIndex(data), weight: jsonBytes.byteLength }
      }, { signal: controller.signal })
      if (!active.has(id)) return
      self.postMessage({ id, data: index.query(query) })
    } else {
      const { data } = await loadJson(url, sha256, sourceSha256, mediaType, controller.signal)
      if (!active.has(id)) return
      self.postMessage({ id, data })
    }
  } catch (error) {
    if (!controller.signal.aborted) self.postMessage({ id, error: error instanceof Error ? error.message : String(error) })
  } finally {
    active.delete(id)
  }
}

export {}
