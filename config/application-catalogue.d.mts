import type { EvolutionEvent } from '../src/types/catalog'

export function mergeExtinctionEvents(events: readonly { id: string }[]): Omit<EvolutionEvent, 'confidence' | 'referenceIds'>[]
