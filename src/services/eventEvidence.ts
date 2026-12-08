import type { EvidenceClaim, EvolutionEvent, ReferenceRecord } from '../types/catalog'
import type { EventOutline } from './eventOutline'

export interface EventEvidence {
  /** The full event: its outline with the evidence fields put back. */
  event: Omit<EvolutionEvent, 'settlement'> & Pick<EventOutline, 'settlement'>
  /** Claims whose subject is this event, with their Chinese rationale. */
  claims: EvidenceClaim[]
  references: (ids: string[]) => ReferenceRecord[]
  claimStatementZh: (statement: string) => string | undefined
}

type EvidenceDocument = (typeof import('../../data/events~evidence.json'))['default']
let loading: Promise<EvidenceDocument> | null = null
let loaded: EvidenceDocument | null = null
let referenceById: Map<string, ReferenceRecord> | null = null

/** Loads the evidence of every event once (events~evidence.json). */
export function loadEventEvidence(): Promise<void> {
  loading ??= import('../../data/events~evidence.json').then(({ default: document }) => {
    referenceById = new Map(document.references.map(reference => [reference.id, reference]))
    return loaded = document
  })
  return loading.then(() => undefined, error => { loading = null; throw error })
}

export function eventEvidenceLoaded(): boolean {
  return loaded !== null
}

/** The evidence of one event, or null until loadEventEvidence has finished. */
export function eventEvidence(outline: EventOutline): EventEvidence | null {
  if (!loaded || !referenceById) return null
  const document = loaded, references = referenceById
  // Extinction settlements without a catalogue entry have no record.
  const record: Partial<EvolutionEvent> | undefined = document.events[outline.id]
  const event = {
    ...outline,
    claimIds: [], evidenceItems: [], uncertaintyItems: [],
    confidence: 'low', referenceIds: [],
    ...record,
  } as EventEvidence['event']
  const subject = `event:${outline.id}`
  return {
    event,
    claims: document.claims.filter(claim => claim.subjectId === subject),
    references: ids => ids.flatMap(id => references.get(id) ?? []),
    claimStatementZh: statement => document.claimStatementsZh[statement],
  }
}
