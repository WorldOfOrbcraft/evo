import { memoLast } from '@dajiaohuang/orbcraft/data/cache'
import type { VerificationFailure } from '@dajiaohuang/orbcraft/data/verified'
import type { CatalogueRecord, RuntimeSearchEntry } from './types'

export type RuntimeRowQuery =
  | { kind: 'content'; text: string; limit: number }
  | { kind: 'catalogue'; text: string; limit: number }
  | { kind: 'ids'; ids: string[] }

export interface RuntimeRowResult<T> { records: T[]; totalMatches: number }

// Hard limit for one runtime data file, transmitted and decoded. The largest
// published file decodes to about 21 MB (catalogue/search/name-po.jsonl.gz in
// release 2026.09-2026.10-static-v5-rc156); the limit leaves a wide margin for
// larger native-full shards and only stops a runaway or hostile body.
export const RUNTIME_FILE_MAX_BYTES = 256 * 1024 * 1024

/** Evo's wording for a runtime file that could not be fetched or does not match its descriptor. */
export function runtimeDataError(failure: VerificationFailure, label: string): Error {
  if (failure.kind === 'http') return new Error(`Static data request failed (${failure.status}) for ${label}`)
  return new Error('decoded' in failure && failure.decoded ? `Decompressed checksum mismatch for ${label}` : `Checksum mismatch for ${label} after network refetch`)
}

const statusOrder: Record<CatalogueRecord['status'], number> = { accepted: 0, synonym: 1, 'ambiguous-synonym': 2, misapplied: 3 }
export function compareCatalogueRecords(left: CatalogueRecord, right: CatalogueRecord): number {
  return statusOrder[left.status] - statusOrder[right.status]
    || left.normalizedName.length - right.normalizedName.length
    || left.scientificName.localeCompare(right.scientificName)
    || (left.authorship ?? '').localeCompare(right.authorship ?? '')
    || left.id.localeCompare(right.id)
}

/** Owned by the worker in browsers; the same evaluator serves the fallback. */
export function createRuntimeRowIndex(data: unknown[]) {
  // Each index is built on the first query of its kind.
  const ids = memoLast(() => new Map(data.map((row) => [(row as { id: string }).id, row])))
  const catalogue = memoLast(() => [...data as CatalogueRecord[]].sort(compareCatalogueRecords))
  const content = memoLast(() => (data as RuntimeSearchEntry[]).map((row) => ({ row, terms: [row.title, row.titleEn, row.titleZh, ...row.terms]
    .filter((value) => value !== null && value !== undefined).map((value) => String(value).toLocaleLowerCase()) })))
  return (query: RuntimeRowQuery): RuntimeRowResult<unknown> => {
    if (query.kind === 'ids') {
      const byId = ids()
      const records = query.ids.flatMap((id) => byId.has(id) ? [byId.get(id)] : [])
      return { records, totalMatches: records.length }
    }
    if (query.kind === 'catalogue') {
      const matches = catalogue().filter((row) => row.normalizedName.startsWith(query.text))
      // Preserve the existing exact-name ambiguity contract, including all
      // homonyms when the exact set exceeds the normal preview size.
      const exact = matches.filter((row) => row.normalizedName === query.text)
      const records = [...new Set([...matches.slice(0, query.limit), ...exact])]
      return { records, totalMatches: matches.length }
    }
    const seen = new Set<string>()
    const records: RuntimeSearchEntry[] = []
    let totalMatches = 0
    for (const { row, terms } of content()) {
      const key = `${row.kind}:${row.id}`
      if (seen.has(key) || !terms.some((term) => term.includes(query.text))) continue
      seen.add(key)
      totalMatches += 1
      if (records.length < query.limit) records.push(row)
    }
    return { records, totalMatches }
  }
}
