export function pbdbOccurrenceOptionalFields(record, referenceYear) {
  return {
    ...(record.pm1 ? { paleoModelId: `pbdb:${record.pm1}` } : {}),
    ...(record.gpl ? { plateId: String(record.gpl) } : {}),
    ...(record.prc ? { coordinatePrecision: record.prc } : {}),
    ...(record.gsc ? { geographicScale: record.gsc } : {}),
    ...(record.rid ? { referenceId: record.rid } : {}),
    ...(record.aut ? { referenceAuthor: record.aut } : {}),
    ...(referenceYear === undefined ? {} : { referenceYear }),
    ...(record.sfm ? { formation: record.sfm } : {}),
    ...(record.smb ? { member: record.smb } : {}),
    ...([record.lt1, record.la1, record.lt2, record.la2].filter(Boolean).length
      ? { lithology: [record.lt1, record.la1, record.lt2, record.la2].filter(Boolean).join('; ') }
      : {}),
    ...(record.env ? { paleoenvironment: record.env } : {}),
    ...(record.tpm ? { specimenBasis: record.tpm } : {}),
  }
}

export function normalizePbdbBaseOccurrence(record) {
  const referenceYear = record.pby && Number.isFinite(Number(record.pby)) ? Number(record.pby) : undefined
  return {
    oid: record.oid ?? '',
    tna: record.tna ?? '',
    idn: [record.idg, record.ids].filter(Boolean).join(' '),
    tid: record.tid ?? '',
    rnk: record.rnk ?? 0,
    lng: String(record.lng ?? ''),
    lat: String(record.lat ?? ''),
    eag: record.eag,
    lag: record.lag,
    ...(Number.isFinite(record.pln) && Number.isFinite(record.pla) ? { paleolng: record.pln, paleolat: record.pla } : {}),
    ...pbdbOccurrenceOptionalFields(record, referenceYear),
    cid: record.cid ?? '',
    oei: record.oei ?? '',
    ...(record.cc2 ? { cc2: record.cc2 } : {}),
    ...(record.stp ? { stp: record.stp } : {}),
  }
}
