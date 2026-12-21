import { createHash } from 'node:crypto'
import { normalizePbdbBaseOccurrence } from './pbdb-occurrence-fields.mjs'

export const TARGETED_PBDB_PAGE_SIZE = 5000
export const TARGETED_PACKAGE_RECORD_LIMIT = 5000

export function sha256(value) {
  return createHash('sha256').update(value).digest('hex')
}

export function numericOccurrenceId(value) {
  const match = String(value ?? '').match(/(\d+)$/)
  return match ? Number(match[1]) : Number.MAX_SAFE_INTEGER
}

export function normalizePbdbOccurrence(record, packageId) {
  return {
    ...normalizePbdbBaseOccurrence(record),
    classification: Object.fromEntries([
      ['phylum', record.phl],
      ['class', record.cll],
      ['order', record.odl],
      ['family', record.fml],
      ['genus', record.gnl],
    ].filter(([, value]) => value)),
    packageId,
    packageAssignmentStatus: 'mapped',
    packageAssignmentBasis: 'targeted-complete-base-id-query',
  }
}

export function queryEligibility(resolution) {
  if (!resolution) return { eligible: false, reason: 'missing-resolution-ledger-entry' }
  if (resolution.resolutionStatus !== 'resolved' || !resolution.pbdbId || !resolution.acceptedName) {
    return { eligible: false, reason: resolution.resolutionReason ?? 'unresolved' }
  }
  if (resolution.parentRelationshipKind === 'taxonomic-parent' && !resolution.lineageCompatibility?.startsWith('compatible-')) {
    return { eligible: false, reason: resolution.lineageCompatibility === 'incompatible' ? 'incompatible-lineage' : 'lineage-not-verified' }
  }
  if (!resolution.parentRelationshipKind || !resolution.lineageCompatibility) return { eligible: false, reason: 'lineage-not-verified' }
  return { eligible: true, reason: 'resolution-ledger-accepted-mapping' }
}

export function checksumRows(rows) {
  const hash = createHash('sha256')
  for (const row of rows) hash.update(`${JSON.stringify(row)}\n`)
  return hash.digest('hex')
}

export function checksumOccurrenceIds(ids) {
  return sha256(ids.join('\n'))
}
