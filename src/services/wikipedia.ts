import { expandSourceLink } from '../utils/sourceLink'
import { ByteCache } from '@dajiaohuang/orbcraft/data/cache'
import { deadlineSignal, lazyOnce, raceAbort } from '@dajiaohuang/orbcraft/data/concurrency'
import { hashShardPrefix } from '@dajiaohuang/orbcraft/data/shards'
import { fetchJson, fetchVerified, isSha256Hex, parseVerifiedJson } from '@dajiaohuang/orbcraft/data/verified'

export interface WikipediaEntry {
  status: 'matched' | 'missing' | 'ambiguous' | 'not-applicable'
  title?: string
  url?: string
  zhTitle?: string
  scope?: string
}
interface WikipediaMapping { entries: Record<string, WikipediaEntry> }
export interface CatalogueOption { item: string; ranks?: string[]; parentNames?: string[]; url: string }
interface CatalogueEntry { status: string; item?: string; ranks?: string[]; url?: string; scope?: string; options?: CatalogueOption[] }
interface CatalogueManifest { schemaVersion: 1; releaseAlias: string; status: string; stats: { totalNodes: number; queriedNodes: number; pendingNodes: number; matchedWithAbstract: number; matchedAwaitingAbstract: number; candidatesWithAbstract: number; candidatesAwaitingAbstract: number }; shards: Record<string, { path: string; sha256: string; bytes: number; sourceSha256: string; sourceBytes: number }> }
interface CatalogueShard { schemaVersion: 1; releaseAlias: string; entries: Record<string, CatalogueEntry> }
// The eight most recently used verified shards, keyed by their checksum-named
// path; concurrent reads share one download.
const catalogueShards = ByteCache.count<CatalogueShard, string>(8)
const base = () => `${import.meta.env.BASE_URL}wikipedia/`
const catalogueBase = () => import.meta.env.MODE === 'hosted' || import.meta.env.MODE === 'production'
  ? `${import.meta.env.BASE_URL}catalogue-wikipedia/`
  : base() + 'col/'

export const WIKIPEDIA_REQUEST_TIMEOUT_MS = 12000
// Bounds one unpinned index file (mapping or manifest).
const WIKIPEDIA_INDEX_MAX_BYTES = 64 * 1024 * 1024

// A deadline belongs to the shared download, not an individual dialog. Closing
// one consumer must not cancel another consumer's request.
async function request<T>(read: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const deadline = deadlineSignal(WIKIPEDIA_REQUEST_TIMEOUT_MS, { reason: () => {
    const error = new Error('Wikipedia link data request timed out')
    error.name = 'TimeoutError'
    return error
  } })
  try { return await raceAbort(read(deadline.signal), deadline.signal) }
  finally { deadline.clear() }
}

async function jsonFile<T>(path: string, directory = base()): Promise<T> {
  return request(signal => fetchJson<T>(directory + path, {
    maximumBytes: WIKIPEDIA_INDEX_MAX_BYTES, signal,
    createError: failure => new Error(failure.kind === 'status' ? `Local Wikipedia data unavailable (${failure.status})` : 'Local Wikipedia data is not valid JSON or exceeds its size limit'),
  }))
}

// Each index loads once; a failed load is retried by the next call.
export const loadWikipediaMapping = lazyOnce(async () => {
  if (import.meta.env.MODE !== 'hosted' && import.meta.env.MODE !== 'production') return jsonFile<WikipediaMapping>('mapping.json')
  const mapping = await jsonFile<WikipediaMapping>('atlas.json', catalogueBase())
  for (const entry of Object.values(mapping.entries)) {
    if (entry.url) entry.url = expandSourceLink(entry.url)
  }
  return mapping
})

export const loadCatalogueWikipediaManifest = lazyOnce(async () => {
  const manifest = await jsonFile<CatalogueManifest>('manifest.json', catalogueBase())
  if (manifest.schemaVersion !== 1 || manifest.releaseAlias !== 'COL26.8' || !manifest.shards) throw new Error('Wrong catalogue Wikipedia release')
  return manifest
})

/** A caller that aborts rejects at once; the shard download continues and is cached. */
export async function loadCatalogueWikipedia(id: string, signal?: AbortSignal): Promise<CatalogueEntry | null> {
  const manifest = await loadCatalogueWikipediaManifest()
  const prefix = await hashShardPrefix(id)
  const file = manifest.shards[prefix]
  if (!file || typeof file.sha256 !== 'string' || file.path !== `id-${prefix}-${file.sha256.slice(0, 16)}.json.gz` || !isSha256Hex(file.sha256)) throw new Error('Invalid catalogue Wikipedia descriptor')
  const shard = await catalogueShards.get(file.path, () => request(async signal => {
    // The descriptor pins both sizes, so the larger one bounds the download and the decoded shard.
    const decoded = await fetchVerified({ url: catalogueBase() + file.path, sha256: file.sha256, bytes: file.bytes, sourceSha256: file.sourceSha256, sourceBytes: file.sourceBytes }, {
      maximumBytes: Math.max(file.bytes, file.sourceBytes, 1), signal,
      createError: failure => new Error(failure.kind === 'http' ? 'Catalogue Wikipedia shard unavailable' : `Catalogue Wikipedia shard ${failure.kind === 'size' ? 'size' : 'hash'} mismatch`),
    })
    const value = parseVerifiedJson<CatalogueShard>(decoded)
    if (value.schemaVersion !== 1 || value.releaseAlias !== 'COL26.8' || !value.entries || Array.isArray(value.entries)) throw new Error('Invalid catalogue Wikipedia shard')
    return value
  }), { signal, abandon: 'detach' })
  const entry = shard.entries[id]
  if (!entry || !Object.hasOwn(shard.entries, id)) return null
  return {
    ...entry,
    ...(entry.item ? { item: expandSourceLink(entry.item) } : {}),
    ...(entry.ranks ? { ranks: entry.ranks.map(expandSourceLink) } : {}),
    ...(entry.url ? { url: expandSourceLink(entry.url) } : {}),
    ...(entry.options ? { options: entry.options.map(option => ({
      ...option,
      ...(option.ranks ? { ranks: option.ranks.map(expandSourceLink) } : {}),
      item: option.item && expandSourceLink(option.item), url: option.url && expandSourceLink(option.url),
    })) } : {}),
  }
}
