import { ByteCache } from '@dajiaohuang/orbcraft/data/cache'
import { lazyOnce } from '@dajiaohuang/orbcraft/data/concurrency'
import { hashShardPrefix } from '@dajiaohuang/orbcraft/data/shards'
import { fetchVerified, parseVerifiedJson } from '@dajiaohuang/orbcraft/data/verified'

export interface WikipediaEntry {
  status: 'matched' | 'missing' | 'ambiguous' | 'not-applicable'
  title?: string
  url?: string
  zhTitle?: string
  scope?: string
}
interface WikipediaMapping { entries: Record<string, WikipediaEntry> }
export interface CatalogueOption { item: string; parentNames?: string[]; url: string }
interface CatalogueEntry { status: string; url?: string; scope?: string; options?: CatalogueOption[] }
interface CatalogueManifest { schemaVersion: 1; releaseAlias: string; status: string; stats: { totalNodes: number; queriedNodes: number; pendingNodes: number; matchedWithAbstract: number; matchedAwaitingAbstract: number; candidatesWithAbstract: number; candidatesAwaitingAbstract: number }; shards: Record<string, { path: string; sha256: string; bytes: number; sourceSha256: string; sourceBytes: number }> }
interface CatalogueShard { schemaVersion: 1; releaseAlias: string; entries: Record<string, CatalogueEntry> }
// The eight most recently used verified shards; concurrent reads share one download.
const catalogueShards = new ByteCache<CatalogueShard>(Infinity, () => 0, { maxEntries: 8 })
const base = () => `${import.meta.env.BASE_URL}wikipedia/`
const catalogueBase = () => import.meta.env.MODE === 'hosted'
  ? `${import.meta.env.BASE_URL}catalogue-wikipedia/`
  : base() + 'col/'

export const WIKIPEDIA_REQUEST_TIMEOUT_MS = 12000

// A deadline belongs to the shared download, not an individual dialog. Closing
// one consumer must not cancel another consumer's request.
async function request<T>(read: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const error = new Error('Wikipedia link data request timed out')
      error.name = 'TimeoutError'
      reject(error)
      controller.abort()
    }, WIKIPEDIA_REQUEST_TIMEOUT_MS)
  })
  try { return await Promise.race([read(controller.signal), deadline]) }
  finally { clearTimeout(timer) }
}

async function jsonFile<T>(path: string, directory = base()): Promise<T> {
  return request(async signal => {
    const response = await fetch(directory + path, { signal })
    if (!response.ok) throw new Error(`Local Wikipedia data unavailable (${response.status})`)
    return response.json() as Promise<T>
  })
}

// Each index loads once; a failed load is retried by the next call.
export const loadWikipediaMapping = lazyOnce(() => jsonFile<WikipediaMapping>('mapping.json'))

export const loadCatalogueWikipediaManifest = lazyOnce(async () => {
  const manifest = await jsonFile<CatalogueManifest>('manifest.json', catalogueBase())
  if (manifest.schemaVersion !== 1 || manifest.releaseAlias !== 'COL26.8' || !manifest.shards) throw new Error('Wrong catalogue Wikipedia release')
  return manifest
})

export async function loadCatalogueWikipedia(id: string): Promise<CatalogueEntry | null> {
  const manifest = await loadCatalogueWikipediaManifest()
  const prefix = await hashShardPrefix(id)
  const file = manifest.shards[prefix]
  if (!file || typeof file.sha256 !== 'string' || file.path !== `id-${prefix}-${file.sha256.slice(0, 16)}.json.gz` || !/^[0-9a-f]{64}$/.test(file.sha256)) throw new Error('Invalid catalogue Wikipedia descriptor')
  const shard = await catalogueShards.get({ resource: file.path, version: '', part: '' }, () => request(async signal => {
    // The descriptor pins both sizes, so the larger one bounds the download and the decoded shard.
    const decoded = await fetchVerified({ url: catalogueBase() + file.path, sha256: file.sha256, bytes: file.bytes, sourceSha256: file.sourceSha256, sourceBytes: file.sourceBytes }, {
      maximumBytes: Math.max(file.bytes, file.sourceBytes, 1), signal,
      createError: failure => new Error(failure.kind === 'http' ? 'Catalogue Wikipedia shard unavailable' : `Catalogue Wikipedia shard ${failure.kind === 'size' ? 'size' : 'hash'} mismatch`),
    })
    const value = parseVerifiedJson<CatalogueShard>(decoded)
    if (value.schemaVersion !== 1 || value.releaseAlias !== 'COL26.8' || !value.entries || Array.isArray(value.entries)) throw new Error('Invalid catalogue Wikipedia shard')
    return value
  }))
  return shard.entries[id] ?? null
}
