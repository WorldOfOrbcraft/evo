// The fossil CSV of the data lab and of the map's interval download (PBDB records, CC0).
import type { FossilOccurrence } from '../types'
import { getSpatialPosition } from '../utils/spatial'

function csvCell(value: unknown): string {
  const raw = String(value ?? '')
  const text = typeof value === 'string' && /^[=+\-@]/.test(raw) ? `'${raw}` : raw
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

export function fossilsToCsv(records: FossilOccurrence[]): string {
  const headers = ['occurrence_id', 'accepted_name', 'identified_name', 'taxon_id', 'early_age_ma', 'late_age_ma', 'country', 'modern_lng', 'modern_lat', 'paleo_lng', 'paleo_lat', 'paleo_model', 'coordinate_precision', 'formation', 'member', 'environment', 'reference_id', 'collection_id']
  const rows = records.map((record) => {
    const modern = getSpatialPosition(record, 'modern')
    const paleo = getSpatialPosition(record, 'paleo')
    return [
    record.oid, record.tna, record.idn, record.tid, record.eag, record.lag, record.cc2,
    modern.mode === 'modern' ? modern.lng : null, modern.mode === 'modern' ? modern.lat : null,
    paleo.mode === 'paleo' ? paleo.lng : null, paleo.mode === 'paleo' ? paleo.lat : null, record.paleoModelId,
    record.coordinatePrecision, record.formation, record.member, record.paleoenvironment,
    record.referenceId, record.cid,
    ].map(csvCell).join(',')
  })
  return [headers.join(','), ...rows].join('\n')
}
