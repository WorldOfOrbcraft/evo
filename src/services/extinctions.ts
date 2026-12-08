import { fromBP, fromMa, indexClaims, indexChronoScale, midpoint } from '@dajiaohuang/orbcraft/content'
import type { ContentEvent } from '@dajiaohuang/orbcraft/content'
import { earthClaims, earthContextUnits, earthEvents, earthRelations, earthSources, extinctionClaims, extinctionContextUnits, extinctionEvents, extinctionRelations, extinctionSources } from '../../config/extinction-content.mjs'
import { icsScale } from '../../config/chrono-scale.mjs'
import { getTimeUnit } from './geology'
import { buildRouteHash } from '../utils/routing'

export const extinctionCatalogue: readonly ContentEvent[] = extinctionEvents
/** Extinctions and the related Earth-system events shown on the same board. */
export const ledgerCatalogue: readonly ContentEvent[] = [...extinctionEvents, ...earthEvents].sort((a, b) => b.time.older - a.time.older)
export const earthEventCatalogue: readonly ContentEvent[] = earthEvents
export const ledgerRelations = [...extinctionRelations, ...earthRelations]
const sources = [...extinctionSources, ...earthSources.filter(source => !extinctionSources.some(item => item.id === source.id))]
export const extinctionEvidence = indexClaims([...extinctionClaims, ...earthClaims], sources)
const contextUnits: Readonly<Record<string, string>> = { ...extinctionContextUnits, ...earthContextUnits }
export const geologicalChronology = indexChronoScale(icsScale)

export function extinctionTimeUnit(event: ContentEvent) {
  return getTimeUnit(event.boundary?.unitId ?? contextUnits[event.id])
}

export function extinctionAnchor(event: ContentEvent): number {
  if (event.time.basis === 'editorial-window') {
    const lastPhase = event.phases?.at(-1)
    if (lastPhase) return midpoint(lastPhase.time)
    if (event.boundary) {
      const unit = extinctionTimeUnit(event)
      if (unit) return fromMa(unit.eag).older
    }
  }
  return midpoint(event.time)
}

export function extinctionScene(event: ContentEvent, view: 'map' | 'tree', age = extinctionAnchor(event)) {
  return buildRouteHash('home', { view, event: event.id, age: String(fromBP(age, 'Ma')) })
}
