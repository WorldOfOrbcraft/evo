/// <reference lib="webworker" />

import { fetchVerified, parseVerifiedJson } from '@dajiaohuang/orbcraft/data/verified'
import { createRuntimeRowIndex, RUNTIME_FILE_MAX_BYTES, runtimeChecksumError, type RuntimeRowQuery } from '../data-client/runtimeQueries'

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

const indexes = new Map<string, { query: ReturnType<typeof createRuntimeRowIndex>; weight: number }>()
const active = new Map<number, AbortController>()
// An input-size budget, not a claim about measured JS heap use.
const INDEX_SOURCE_BUDGET = 24 * 1024 * 1024

self.onmessage = async (event: MessageEvent<RuntimeWorkerRequest>) => {
  if (event.data.clearIndexes) {
    for (const controller of active.values()) controller.abort()
    active.clear()
    indexes.clear()
    return
  }
  const { id, url, sha256, sourceSha256, mediaType, query, cancel } = event.data
  if (cancel) { active.get(id)?.abort(); active.delete(id); return }
  const controller = new AbortController()
  active.set(id, controller)
  const key = `${url}#${sha256 ?? ''}#${sourceSha256 ?? ''}#${mediaType ?? ''}`
  try {
    const cached = query ? indexes.get(key) : undefined
    if (cached && query) {
      indexes.delete(key); indexes.set(key, cached)
      self.postMessage({ id, data: cached.query(query) })
      return
    }
    // A Cache Storage copy is read first; a copy that fails its checksum is evicted and refetched once.
    const jsonBytes = await fetchVerified({ url, sha256: sha256 || undefined, sourceSha256: sourceSha256 || undefined },
      { maximumBytes: RUNTIME_FILE_MAX_BYTES, cacheStorage: true, signal: controller.signal, createError: failure => runtimeChecksumError(failure, url) })
    if (!active.has(id)) return
    const data = parseVerifiedJson<unknown>(jsonBytes, mediaType)
    if (!active.has(id)) return
    if (query) {
      if (!Array.isArray(data)) throw new Error('Runtime row query requires an array')
      const index = { query: createRuntimeRowIndex(data), weight: jsonBytes.byteLength }
      indexes.set(key, index)
      let total = [...indexes.values()].reduce((sum, entry) => sum + entry.weight, 0)
      while (total > INDEX_SOURCE_BUDGET || indexes.size > 24) {
        const oldest = indexes.keys().next().value
        if (oldest === undefined) break
        total -= indexes.get(oldest)!.weight
        indexes.delete(oldest)
      }
      self.postMessage({ id, data: index.query(query) })
    } else self.postMessage({ id, data })
  } catch (error) {
    if (!controller.signal.aborted) self.postMessage({ id, error: error instanceof Error ? error.message : String(error) })
  } finally {
    active.delete(id)
  }
}

export {}
