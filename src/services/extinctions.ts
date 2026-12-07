import { fromBP, fromMa, indexClaims, indexChronoScale, midpoint } from '@dajiaohuang/orbcraft/content'
import type { ContentEvent } from '@dajiaohuang/orbcraft/content'
import { extinctionClaims, extinctionContextUnits, extinctionEvents, extinctionSources } from '../../config/extinction-content.mjs'
import { icsScale } from '../../config/chrono-scale.mjs'
import { getTimeUnit } from './geology'
import { buildRouteHash } from '../utils/routing'

export const extinctionCatalogue: readonly ContentEvent[] = extinctionEvents
export const extinctionEvidence = indexClaims(extinctionClaims, extinctionSources)
export const geologicalChronology = indexChronoScale(icsScale)

export function extinctionTimeUnit(event: ContentEvent) {
  return getTimeUnit(event.boundary?.unitId ?? extinctionContextUnits[event.id])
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
