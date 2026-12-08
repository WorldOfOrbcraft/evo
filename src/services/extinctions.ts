import { indexClaims } from '@dajiaohuang/orbcraft/content'
import type { ContentEvent } from '@dajiaohuang/orbcraft/content'
import { earthClaims, earthEvents, earthRelations, earthSources, extinctionClaims, extinctionEvents, extinctionRelations, extinctionSources } from '../../config/extinction-content.mjs'

export const extinctionCatalogue: readonly ContentEvent[] = extinctionEvents
/** Extinctions and the related Earth-system events shown on the same board. */
export const ledgerCatalogue: readonly ContentEvent[] = [...extinctionEvents, ...earthEvents].sort((a, b) => b.time.older - a.time.older)
export const earthEventCatalogue: readonly ContentEvent[] = earthEvents
export const ledgerRelations = [...extinctionRelations, ...earthRelations]
const sources = [...extinctionSources, ...earthSources.filter(source => !extinctionSources.some(item => item.id === source.id))]
export const extinctionEvidence = indexClaims([...extinctionClaims, ...earthClaims], sources)
export { extinctionAnchor, extinctionScene, extinctionTimeUnit, geologicalChronology } from './extinctionTime'
