import timeScale from './ics-time-scale.json' with { type: 'json' }
import { extinctionClaims, extinctionEvents } from './extinction-content.mjs'
import { scaleId } from './chrono-scale.mjs'

const claimsById = new Map(extinctionClaims.map(claim => [claim.id, claim]))

export function mergeExtinctionEvents(events) {
  const byId = new Map(events.map(event => [event.id, event]))
  for (const settlement of extinctionEvents) {
    const { id, title, kind, time, regions, claims } = settlement
    const summary = claimsById.get(claims[0]).statement
    const existing = byId.get(id)
    byId.set(id, {
      id,
      title: title.en,
      titleZh: title.zh,
      category: kind,
      startAge: time.older / 1e6,
      endAge: time.younger / 1e6,
      regions: regions ?? [],
      clades: [],
      summary: summary.en,
      summaryZh: summary.zh,
      claimIds: [],
      evidenceItems: [],
      uncertaintyItems: [],
      ...existing,
      settlement,
    })
  }
  return [...byId.values()]
}

export function updateCatalogueManifest(manifest, events, checksums) {
  return {
    ...manifest,
    records: {
      ...manifest.records,
      timeScaleUnits: timeScale.units.length,
      evolutionEvents: events.length,
      extinctionSettlements: extinctionEvents.length,
    },
    contentPacks: {
      ...manifest.contentPacks,
      geologicalTime: `/evo/packs/${scaleId}.json`,
      extinctionEvents: '/evo/packs/extinctions.json',
    },
    ...(manifest.checksums && checksums ? { checksums: { ...manifest.checksums, ...checksums } } : {}),
  }
}
