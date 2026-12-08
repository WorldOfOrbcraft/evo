import outlineData from '../../data/events~outline.json'
import { mergeExtinctionEvents } from '../../config/application-catalogue.mjs'
import type { EvolutionEvent } from '../types/catalog'
import { isPagesPreview, isPreviewEventAllowed } from '../config/pagesPreview'

// The events page's first view: every event with its heading, time, places,
// branches, summary and extinction settlement, but none of its evidence. An
// outline says that an event exists, not how it is supported: its evidence
// arrives with loadEventEvidence (./eventEvidence).
export type EventOutline = Omit<EvolutionEvent, 'claimIds' | 'evidenceItems' | 'uncertaintyItems' | 'readerSections' | 'readerSources' | 'confidence' | 'referenceIds'>

const allOutlines = (mergeExtinctionEvents(outlineData) as EvolutionEvent[])
  .map(({ claimIds: _claimIds, evidenceItems: _evidence, uncertaintyItems: _uncertainty, ...outline }) => outline as EventOutline)
export const eventOutlines: EventOutline[] = isPagesPreview ? allOutlines.filter(event => isPreviewEventAllowed(event.id)) : allOutlines
const outlineById = new Map(eventOutlines.map(event => [event.id, event]))

export function getEventOutline(id: string | null): EventOutline | null {
  return id ? outlineById.get(id) ?? null : null
}
