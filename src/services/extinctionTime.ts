import { fromBP, fromMa, indexChronoScale, midpoint } from '@dajiaohuang/orbcraft/content'
import type { ContentEvent } from '@dajiaohuang/orbcraft/content'
import outline from 'virtual:evo-extinction-outline'
import { icsScale } from '../../config/chrono-scale.mjs'
import { getTimeUnit } from './geology'
import { buildRouteHash } from '../utils/routing'

// Times, anchors and scenes of the extinction and Earth-system events, which the
// geological timeline and map need without the evidence the ledger shows. The
// events here are outlines (scripts/extinction-outline.mjs): every claims list
// is empty and measures, causes, datings and summaries are left out. Time
// anchors read only the time, phases and boundary, which the outline keeps.

/** Outlines of the extinction events, in pack order. */
export const extinctionOutlines: readonly ContentEvent[] = outline.extinctionEvents
const contextUnits: Readonly<Record<string, string>> = outline.contextUnits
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

/**
 * The extinction settlements merged into the timeline's event list as the
 * catalogue merges them (config/application-catalogue.mjs mergeExtinctionEvents),
 * with the fields the timeline lists.
 */
export function mergeExtinctionTimeline<T extends { id: string }>(events: readonly T[]) {
  const byId = new Map<string, T | { id: string; title: string; titleZh: string; category: string; startAge: number; endAge: number }>(events.map(event => [event.id, event]))
  for (const { id, title, kind, time } of extinctionOutlines) {
    byId.set(id, { id, title: title.en, titleZh: title.zh ?? title.en, category: kind, startAge: time.older / 1e6, endAge: time.younger / 1e6, ...byId.get(id) })
  }
  return [...byId.values()]
}
