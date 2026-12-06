import { ByteCache } from '@dajiaohuang/orbcraft/data/cache'
import type { FossilOccurrence } from '../types'
import type { TaxonOccurrenceQueryResult, TaxonQueryScope } from '../types'
import { loadOccurrenceManifest, loadPackageManifest, loadRuntimeFile, runtimeCaches } from '../data-client/staticDataClient'

export const FOSSIL_PERIODS = Object.freeze([
  'Cambrian', 'Ordovician', 'Silurian', 'Devonian', 'Carboniferous', 'Permian',
  'Triassic', 'Jurassic', 'Cretaceous', 'Paleogene', 'Neogene', 'Quaternary',
])

// One entry per geological period, so nothing is ever evicted. Both caches hold
// runtime data and are cleared with the other runtime caches.
const fossilStore = runtimeCaches.add('fossils-by-period', ByteCache.count<FossilOccurrence[], string>(FOSSIL_PERIODS.length))
interface TargetedPackageSnapshot {
  packageId: string
  uniqueOccurrenceCount: number
  queryResults: Array<{ entityId: string; upstreamReportedTotal: number; paginationComplete: boolean }>
  records: Array<FossilOccurrence & { matchedEntityIds: string[] }>
}
// One entry per package, unbounded as before; a failed load is retried by the next call.
const targetedPackageSnapshots = runtimeCaches.add('targeted-package-snapshots', ByteCache.count<TargetedPackageSnapshot, string>(Number.POSITIVE_INFINITY))

function loadTargetedPackageSnapshot(packageId: string): Promise<TargetedPackageSnapshot> {
  return targetedPackageSnapshots.get(packageId, () => loadPackageManifest(packageId).then((manifest) => {
    const file = manifest.files.occurrenceSnapshot
    if (!file) throw new Error(`${packageId} package manifest is missing its targeted occurrence snapshot`)
    return loadRuntimeFile<TargetedPackageSnapshot>(file)
  }))
}
interface EntityOccurrenceIndexEntry {
  entityId: string
  packageId: string
  externalTaxonId: string | null
  scientificNameNormalized: string
  descendantTaxonIds: string[]
  descendantScientificNames: string[]
  queryStatus: 'complete-query-observed' | 'complete-query-zero' | 'incompatible-lineage' | 'lineage-not-verified' | 'resolved-and-observed' | 'resolved-zero-in-bounded-sample' | 'external-id-unresolved' | 'navigation-only' | 'historical-grade' | 'outside-snapshot-scope'
  matchMethods: { exactExternalId: number; acceptedName: number; higherClassification: number }
  completeSnapshotAvailable: boolean
  completeSnapshotRows: number | null
  periods: string[]
  matchedTotal: number
}

interface EntityOccurrenceIndex {
  sourceTotal: number
  samplingMethod: string
  nodes: Record<string, EntityOccurrenceIndexEntry>
}

export async function getFossilsByInterval(period: string): Promise<FossilOccurrence[]> {
  if (!FOSSIL_PERIODS.includes(period)) return []
  return fossilStore.get(period, async () => {
    const manifest = await loadOccurrenceManifest()
    const shards = manifest.periods[period] ?? []
    return (await Promise.all(shards.map((file) => loadRuntimeFile<FossilOccurrence[]>(file)))).flat()
  })
}

export async function getFossilsByEntity(
  entityId: string,
  scope: TaxonQueryScope = 'descendants',
): Promise<TaxonOccurrenceQueryResult> {
  const { default: entityOccurrenceIndexData } = await import('../../data/indexes/entity-occurrence-index.json')
  const entityOccurrenceIndex = entityOccurrenceIndexData as EntityOccurrenceIndex
  const indexed = entityOccurrenceIndex.nodes[entityId]
  if (indexed?.completeSnapshotAvailable) {
    const targetedSnapshot = await loadTargetedPackageSnapshot(indexed.packageId)
    const completeQuery = targetedSnapshot.queryResults.find((entry) => entry.entityId === entityId)
    if (!completeQuery) throw new Error(`Targeted occurrence snapshot metadata is missing ${entityId}`)
    const represented = targetedSnapshot.records.filter((record) => record.matchedEntityIds.includes(entityId))
    const records = scope === 'exact'
      ? represented.filter((record) => record.tid === indexed.externalTaxonId || (record.tna ?? '').trim().toLocaleLowerCase() === indexed.scientificNameNormalized)
      : represented
    return {
      entityId, scope, effectiveScope: scope, indexStatus: 'hit', fallbackApplied: false,
      queryStatus: completeQuery.upstreamReportedTotal ? 'complete-query-observed' : 'complete-query-zero', matchMethods: indexed?.matchMethods ?? { exactExternalId: 0, acceptedName: 0, higherClassification: 0 },
      sourceTotal: targetedSnapshot.uniqueOccurrenceCount, matchedTotal: scope === 'descendants' ? completeQuery.upstreamReportedTotal : records.length,
      rowsLoaded: records.length, truncated: !completeQuery.paginationComplete || represented.length < completeQuery.upstreamReportedTotal,
      samplingMethod: 'complete paginated PBDB base-id ID ledger with bounded package details', loadedPeriods: [...FOSSIL_PERIODS], records,
    }
  }
  const fallbackApplied = !indexed
  const effectiveScope: TaxonQueryScope = fallbackApplied ? 'exact' : scope
  const taxonIds = effectiveScope === 'descendants' && indexed
    ? new Set(indexed.descendantTaxonIds)
    : new Set(indexed?.externalTaxonId ? [indexed.externalTaxonId] : [])
  const scientificNames = effectiveScope === 'descendants' && indexed
    ? new Set(indexed.descendantScientificNames)
    : new Set(indexed ? [indexed.scientificNameNormalized] : [])
  const periods = indexed?.periods.length ? indexed.periods : [...FOSSIL_PERIODS]
  const chunks = await Promise.all(periods.map(getFossilsByInterval))
  const records = chunks.flat().filter((occurrence) => {
    if (occurrence.tid && taxonIds.has(occurrence.tid)) return true
    if (occurrence.tna && scientificNames.has(occurrence.tna.trim().toLocaleLowerCase())) return true
    if (effectiveScope === 'exact') return false
    return Object.values(occurrence.classification ?? {}).some((name) => scientificNames.has(name.trim().toLocaleLowerCase()))
  })
  return {
    entityId,
    scope,
    effectiveScope,
    indexStatus: indexed ? 'hit' : 'miss',
    fallbackApplied,
    queryStatus: indexed?.queryStatus ?? 'outside-snapshot-scope',
    matchMethods: indexed?.matchMethods ?? { exactExternalId: 0, acceptedName: 0, higherClassification: 0 },
    sourceTotal: entityOccurrenceIndex.sourceTotal,
    matchedTotal: records.length,
    rowsLoaded: records.length,
    truncated: false,
    samplingMethod: entityOccurrenceIndex.samplingMethod,
    loadedPeriods: periods,
    records,
  }
}

export async function getAllFossils(): Promise<FossilOccurrence[]> {
  const chunks = await Promise.all(FOSSIL_PERIODS.map(getFossilsByInterval))
  return chunks.flat()
}

export function getLoadedFossilTotal(period: string): number {
  return fossilStore.peek(period)?.length ?? 0
}
