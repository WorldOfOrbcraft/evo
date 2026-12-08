import outlineData from '../../data/events~outline.json'
import type { EvolutionEvent } from '../types/catalog'
import { isPagesPreview, isPreviewEventAllowed } from '../config/pagesPreview'

// The events page's first view: every event, extinction settlements included,
// with its heading, time, places, branches and summary, but none of its
// evidence. An outline says that an event exists, not how it is supported: its
// evidence arrives with loadEventEvidence (./eventEvidence). `settlement` only
// says that the extinction ledger holds a settlement for the event.
export type EventOutline = Omit<EvolutionEvent, 'claimIds' | 'evidenceItems' | 'uncertaintyItems' | 'readerSections' | 'readerSources' | 'confidence' | 'referenceIds' | 'settlement' | 'category'>
  & { category: EvolutionEvent['category'] | string; settlement?: true }

const allOutlines = outlineData as EventOutline[]
export const eventOutlines: EventOutline[] = isPagesPreview ? allOutlines.filter(event => isPreviewEventAllowed(event.id)) : allOutlines
const outlineById = new Map(eventOutlines.map(event => [event.id, event]))

export function getEventOutline(id: string | null): EventOutline | null {
  return id ? outlineById.get(id) ?? null : null
}
