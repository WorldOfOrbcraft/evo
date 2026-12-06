import { ByteCache } from '@dajiaohuang/orbcraft/data/cache'
import { lazyOnce } from '@dajiaohuang/orbcraft/data/concurrency'
import { fetchVerified, parseVerifiedJson } from '@dajiaohuang/orbcraft/data/verified'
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
// The eight most recently used verified shards; concurrent reads share one download.
const shards = new ByteCache<HigherShard>(Infinity, () => 0, { maxEntries: 8 })

// Loaded once; a failed load is retried by the next search.
const manifest = lazyOnce(async (): Promise<HigherManifest | null> => {
  const response = await fetch(`${base()}manifest.json`)
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`Higher taxon search index unavailable (${response.status})`)
  const value = await response.json() as HigherManifest
  if (value.schemaVersion !== 1 || value.releaseAlias !== 'COL26.8' || !value.files) throw new Error('Wrong higher taxon search release')
  return value
})

async function shard(prefix: string, file: HigherFile): Promise<HigherShard> {
  if (!/^[a-z0-9_]{2}$/.test(prefix) || !/^[0-9a-f]{64}$/.test(file.sha256) || file.path !== `${prefix}-${file.sha256.slice(0, 16)}.json.gz`) throw new Error('Invalid higher taxon search shard')
  if (!/^[0-9a-f]{64}$/.test(file.sourceSha256)) throw new Error('Higher taxon search shard size mismatch')
  return shards.get({ resource: file.path, version: '', part: '' }, async () => {
    // The descriptor pins both sizes, so the larger one bounds the download and the decoded shard.
    const bytes = await fetchVerified({ url: base() + file.path, sha256: file.sha256, bytes: file.bytes, sourceSha256: file.sourceSha256, sourceBytes: file.sourceBytes }, {
      maximumBytes: Math.max(file.bytes, file.sourceBytes, 1),
      createError: failure => new Error(failure.kind === 'http' ? 'Higher taxon search shard unavailable' : `Higher taxon search shard ${failure.kind === 'size' ? 'size' : 'hash'} mismatch`),
    })
    const value = parseVerifiedJson<HigherShard>(bytes)
    if (value.schemaVersion !== 1 || value.releaseAlias !== 'COL26.8' || value.prefix !== prefix || !Array.isArray(value.records) || value.records.length !== file.records) throw new Error('Invalid higher taxon search data')
    return value
  })
}

export async function searchHigherCatalogue(query: string, limit: number, signal: AbortSignal): Promise<BackendNameSearchRecord[]> {
  const normalized = normalizeCatalogueQuery(query), compact = normalized.replaceAll(' ', '')
  if (!compact) return []
  const prefix = prefixShardKey(compact), [index, catalogue] = await Promise.all([manifest(), loadCatalogueManifest()])
  if (signal.aborted) throw new DOMException('Search cancelled', 'AbortError')
  if (!index) return []
  const hierarchyFiles = catalogue.hierarchy.nodes.files
  if (index.nodes !== catalogue.hierarchy.counts.higherTaxonNodes || !index.hierarchyNodeHashes || Object.keys(index.hierarchyNodeHashes).length !== hierarchyFiles.length || hierarchyFiles.some(file => !file.sha256 || index.hierarchyNodeHashes[file.prefix] !== file.sha256)) throw new Error('Higher taxon search does not match the current tree')
  const file = index.files[prefix]
  if (!file) return []
  const value = await shard(prefix, file)
  if (signal.aborted) throw new DOMException('Search cancelled', 'AbortError')
  const matches = value.records.filter(row => compact.length < 3
    ? row.normalizedBare === normalized || row.normalizedName === normalized
    : row.normalizedBare.startsWith(normalized) || row.normalizedName.startsWith(normalized))
  const exact = matches.filter(row => row.normalizedBare === normalized || row.normalizedName === normalized)
  const selected = [...new Map([...exact, ...matches.slice(0, limit)].map(row => [row.id, row])).values()]
  return selected.map(row => ({ id: row.id, kind: 'catalogue-name', title: row.scientificName, authorship: row.authorship, status: row.status, acceptedId: null, parentId: row.parentId, sourceDatasetId: row.sourceDatasetId, source: index.releaseAlias }))
}
