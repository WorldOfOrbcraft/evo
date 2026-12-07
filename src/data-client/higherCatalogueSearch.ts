import { ByteCache } from '@dajiaohuang/orbcraft/data/cache'
import { lazyOnce } from '@dajiaohuang/orbcraft/data/concurrency'
import { fetchVerified, fetchVerifiedJson, isSha256Hex, parseVerifiedJson } from '@dajiaohuang/orbcraft/data/verified'
import { prefixShardKey } from '@dajiaohuang/orbcraft/data/shards'
import type { BackendNameSearchRecord } from './backendClient'
import { loadCatalogueManifest, normalizeCatalogueQuery } from './staticDataClient'

interface HigherRecord {
  id: string
  scientificName: string
  authorship: string | null
  rank: string | null
  status: string
  parentId: string | null
  sourceDatasetId: string | null
  normalizedName: string
  normalizedBare: string
}
interface HigherFile { path: string; sha256: string; bytes: number; sourceSha256: string; sourceBytes: number; records: number }
interface HigherManifest { schemaVersion: 1; releaseAlias: string; nodes: number; hierarchyNodeHashes: Record<string, string>; files: Record<string, HigherFile> }
interface HigherShard { schemaVersion: 1; releaseAlias: string; prefix: string; records: HigherRecord[] }

const base = () => `${import.meta.env.BASE_URL}higher-search/`
// The eight most recently used verified shards, keyed by their checksum-named
// path; concurrent reads share one download.
const shards = ByteCache.count<HigherShard, string>(8)
const searchCancelled = () => new DOMException('Search cancelled', 'AbortError')

// Loaded once; a failed load is retried by the next search.
const manifest = lazyOnce(async (): Promise<HigherManifest | null> => {
  const value = await fetchVerifiedJson<HigherManifest>({ url: `${base()}manifest.json` }, {
    maximumBytes: 16 * 1024 * 1024,
    createError: failure => Object.assign(new Error(failure.kind === 'http' ? `Higher taxon search index unavailable (${failure.status})` : 'Higher taxon search index exceeds its size limit'),
      { missing: failure.kind === 'http' && failure.status === 404 }),
  }).catch((error: unknown) => { if ((error as { missing?: boolean }).missing) return null; throw error })
  if (!value) return null
  if (value.schemaVersion !== 1 || value.releaseAlias !== 'COL26.8' || !value.files) throw new Error('Wrong higher taxon search release')
  return value
})

async function shard(prefix: string, file: HigherFile, signal: AbortSignal): Promise<HigherShard> {
  if (!/^[a-z0-9_]{2}$/.test(prefix) || !isSha256Hex(file.sha256) || file.path !== `${prefix}-${file.sha256.slice(0, 16)}.json.gz`) throw new Error('Invalid higher taxon search shard')
  if (!isSha256Hex(file.sourceSha256)) throw new Error('Higher taxon search shard size mismatch')
  // A cancelled search rejects at once; the shard download continues and is cached for the next one.
  return shards.get(file.path, async () => {
    // The descriptor pins both sizes, so the larger one bounds the download and the decoded shard.
    const bytes = await fetchVerified({ url: base() + file.path, sha256: file.sha256, bytes: file.bytes, sourceSha256: file.sourceSha256, sourceBytes: file.sourceBytes }, {
      maximumBytes: Math.max(file.bytes, file.sourceBytes, 1),
      createError: failure => new Error(failure.kind === 'http' ? 'Higher taxon search shard unavailable' : `Higher taxon search shard ${failure.kind === 'size' ? 'size' : 'hash'} mismatch`),
    })
    const value = parseVerifiedJson<HigherShard>(bytes)
    if (value.schemaVersion !== 1 || value.releaseAlias !== 'COL26.8' || value.prefix !== prefix || !Array.isArray(value.records) || value.records.length !== file.records) throw new Error('Invalid higher taxon search data')
    return value
  }, { signal, abandon: 'detach', abortError: searchCancelled })
}

export async function searchHigherCatalogue(query: string, limit: number, signal: AbortSignal): Promise<BackendNameSearchRecord[]> {
  const normalized = normalizeCatalogueQuery(query), compact = normalized.replaceAll(' ', '')
  if (!compact) return []
  const prefix = prefixShardKey(compact), [index, catalogue] = await Promise.all([manifest(), loadCatalogueManifest()])
  if (signal.aborted) throw searchCancelled()
  if (!index) return []
  const hierarchyFiles = catalogue.hierarchy.nodes.files
  if (index.nodes !== catalogue.hierarchy.counts.higherTaxonNodes || !index.hierarchyNodeHashes || Object.keys(index.hierarchyNodeHashes).length !== hierarchyFiles.length || hierarchyFiles.some(file => !file.sha256 || index.hierarchyNodeHashes[file.prefix] !== file.sha256)) throw new Error('Higher taxon search does not match the current tree')
  const file = index.files[prefix]
  if (!file) return []
  const value = await shard(prefix, file, signal)
  const matches = value.records.filter(row => compact.length < 3
    ? row.normalizedBare === normalized || row.normalizedName === normalized
    : row.normalizedBare.startsWith(normalized) || row.normalizedName.startsWith(normalized))
  const exact = matches.filter(row => row.normalizedBare === normalized || row.normalizedName === normalized)
  const selected = [...new Map([...exact, ...matches.slice(0, limit)].map(row => [row.id, row])).values()]
  return selected.map(row => ({ id: row.id, kind: 'catalogue-name', title: row.scientificName, authorship: row.authorship, status: row.status, acceptedId: null, parentId: row.parentId, sourceDatasetId: row.sourceDatasetId, source: index.releaseAlias }))
}
