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
let mappingPromise: Promise<WikipediaMapping> | undefined
let catalogueManifestPromise: Promise<CatalogueManifest> | undefined
const catalogueShards = new Map<string, Promise<CatalogueShard>>()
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

export function loadWikipediaMapping() {
  if (!mappingPromise) mappingPromise = jsonFile<WikipediaMapping>('mapping.json').catch(error => { mappingPromise = undefined; throw error })
  return mappingPromise
}

export async function loadCatalogueWikipediaManifest(): Promise<CatalogueManifest> {
  if (!catalogueManifestPromise) catalogueManifestPromise = jsonFile<CatalogueManifest>('manifest.json', catalogueBase()).then(manifest => {
    if (manifest.schemaVersion !== 1 || manifest.releaseAlias !== 'COL26.8' || !manifest.shards) throw new Error('Wrong catalogue Wikipedia release')
    return manifest
  }).catch(error => { catalogueManifestPromise = undefined; throw error })
  return catalogueManifestPromise
}

export async function loadCatalogueWikipedia(id: string): Promise<CatalogueEntry | null> {
  const manifest = await loadCatalogueWikipediaManifest()
  const prefix = await hashShardPrefix(id)
  const file = manifest.shards[prefix]
  if (!file || typeof file.sha256 !== 'string' || file.path !== `id-${prefix}-${file.sha256.slice(0, 16)}.json.gz` || !/^[0-9a-f]{64}$/.test(file.sha256)) throw new Error('Invalid catalogue Wikipedia descriptor')
  const key = file.path
  let pending = catalogueShards.get(key)
  if (!pending) {
    pending = request(async signal => {
      // The descriptor pins both sizes, so the larger one bounds the download and the decoded shard.
      const decoded = await fetchVerified({ url: catalogueBase() + file.path, sha256: file.sha256, sourceSha256: file.sourceSha256 },
        { maximumBytes: Math.max(file.bytes, file.sourceBytes, 1), signal })
      if (decoded.byteLength !== file.sourceBytes) throw new Error('Catalogue Wikipedia shard size mismatch')
      const shard = parseVerifiedJson<CatalogueShard>(decoded)
      if (shard.schemaVersion !== 1 || shard.releaseAlias !== 'COL26.8' || !shard.entries || Array.isArray(shard.entries)) throw new Error('Invalid catalogue Wikipedia shard')
      return shard
    }).catch(error => { catalogueShards.delete(key); throw error })
    catalogueShards.set(key, pending)
    if (catalogueShards.size > 8) catalogueShards.delete(catalogueShards.keys().next().value!)
  }
  return (await pending).entries[id] ?? null
}
