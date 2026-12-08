/// <reference lib="webworker" />

import { ByteCache, CacheGroup } from '@dajiaohuang/orbcraft/data/cache'
import { linkSignals } from '@dajiaohuang/orbcraft/data/concurrency'
import { serveWorkerRpc } from '@dajiaohuang/orbcraft/render/worker'
import { fetchVerified, parseVerifiedJson } from '@dajiaohuang/orbcraft/data/verified'
import { packReply, replyTransfer } from '../utils/packedGeometry'
import { createRuntimeRowIndex, RUNTIME_FILE_MAX_BYTES, runtimeDataError, type RuntimeRowQuery } from '../data-client/runtimeQueries'

/** `{id, ...RuntimeWorkerRequest}` calls from the page's WorkerRpc; `{clearIndexes: true}` is a plain message. */
interface RuntimeWorkerRequest {
  url: string
  sha256?: string
  sourceSha256?: string
  mediaType?: 'application/json' | 'application/x-ndjson'
  query?: RuntimeRowQuery
}

// An input-size budget, not a claim about measured JS heap use.
const INDEX_SOURCE_BUDGET = 24 * 1024 * 1024
// Cleared when the page clears its runtime caches (the clearIndexes message).
const workerCaches = new CacheGroup('evo-runtime-worker')
const indexes = workerCaches.add('indexes', new ByteCache<{ query: ReturnType<typeof createRuntimeRowIndex>; weight: number }>(INDEX_SOURCE_BUDGET, entry => entry.weight, { maxEntries: 24 }))
async function loadJson(url: string, sha256: string | undefined, sourceSha256: string | undefined, mediaType: RuntimeWorkerRequest['mediaType'], signal: AbortSignal) {
  // A Cache Storage copy is read first; a copy that fails its checksum is evicted and refetched once.
  const jsonBytes = await fetchVerified({ url, sha256: sha256 || undefined, sourceSha256: sourceSha256 || undefined },
    { maximumBytes: RUNTIME_FILE_MAX_BYTES, cacheStorage: true, signal, createError: failure => runtimeDataError(failure, url) })
  signal.throwIfAborted()
  return { jsonBytes, data: parseVerifiedJson<unknown>(jsonBytes, mediaType) }
}

// Requests in flight end when the page clears its runtime caches.
serveWorkerRpc<RuntimeWorkerRequest, unknown>(async ({ url, sha256, sourceSha256, mediaType, query }, { signal: callSignal }) => {
  const link = linkSignals([callSignal, workerCaches.signal])
  const { signal } = link
  try {
    // A map frame's coordinates go back in one transferred buffer: a structured clone of the
    // 65 Ma coastlines took 28.8 ms of the page's main thread at 4x CPU slowdown, unpacking 18.5.
    if (!query) return packReply((await loadJson(url, sha256, sourceSha256, mediaType, signal)).data)
    // Concurrent queries of one file share a single download and index.
    const index = await indexes.get({ resource: url, version: `${sha256 ?? ''}#${sourceSha256 ?? ''}`, part: mediaType ?? '' }, async loadSignal => {
      const { jsonBytes, data } = await loadJson(url, sha256, sourceSha256, mediaType, loadSignal)
      if (!Array.isArray(data)) throw new Error('Runtime row query requires an array')
      return { query: createRuntimeRowIndex(data), weight: jsonBytes.byteLength }
    }, { signal })
    signal.throwIfAborted()
    return index.query(query)
  } finally {
    link.unlink()
  }
}, {
  transfer: replyTransfer,
  decode(message) {
    const { id, cancel, clearIndexes, ...request } = message as RuntimeWorkerRequest & { id?: number; cancel?: boolean; clearIndexes?: boolean }
    if (clearIndexes) { workerCaches.clear(); return undefined }
    return typeof id === 'number' ? { id, cancel, request } : undefined
  },
})

export {}
