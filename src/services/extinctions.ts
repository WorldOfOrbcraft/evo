import { indexClaims } from '@dajiaohuang/orbcraft/content'
import type { ClaimIndex, ContentEvent } from '@dajiaohuang/orbcraft/content'
import { earthEvents, evidence, extinctionEvents, relations } from 'virtual:evo-ledger'

// The ledger's events and relations arrive with its module; an event's claims and
// sources arrive with its evidence chunk (scripts/extinction-outline.mjs).
export const extinctionCatalogue: readonly ContentEvent[] = extinctionEvents
/** Extinctions and the related Earth-system events shown on the same board. */
export const ledgerCatalogue: readonly ContentEvent[] = [...extinctionEvents, ...earthEvents].sort((a, b) => b.time.older - a.time.older)
export const ledgerRelations = relations

// Every claim an event cites is about that event (validateEvoContent checks it),
// so a measure's citation links to the event whose claims list holds it.
const claimEvent = new Map(ledgerCatalogue.flatMap(event => event.claims.map(id => [id, event.id] as const)))
export const eventOfClaim = (claimId: string) => claimEvent.get(claimId)

const loaded = new Map<string, Promise<ClaimIndex>>()
/** Claims and sources of one event, indexed; the same promise for repeated calls. */
export function loadEventEvidence(eventId: string): Promise<ClaimIndex> {
  let promise = loaded.get(eventId)
  if (!promise) {
    const load = evidence[eventId]
    promise = load ? load().then(({ default: chunk }) => indexClaims(chunk.claims, chunk.sources)) : Promise.reject(new Error(`No evidence for ${eventId}`))
    promise.catch(() => loaded.delete(eventId))
    loaded.set(eventId, promise)
  }
  return promise
}
export { extinctionAnchor, extinctionScene, extinctionTimeUnit, geologicalChronology } from './extinctionTime'
