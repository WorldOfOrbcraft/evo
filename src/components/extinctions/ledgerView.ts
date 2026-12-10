import { createScanSearch, ledgerComparisons, localized, measureKey, measureValue } from '@dajiaohuang/orbcraft/content'
import type { ContentEvent, LedgerSort, Measure, ScanSearch, SearchDocument } from '@dajiaohuang/orbcraft/content'

// View state of the ledger, kept in the route hash so every view is a deep link:
//   #/extinctions?kind=extinction,volcanic&q=anoxia&metric=genus-loss&cause=leading
//     &sort=severity&measure=<measure key>&view=table&compare=a,b,c&id=<selected>
export interface LedgerView {
  kinds: string[]
  query: string
  metric: string
  cause: string
  sort: LedgerSort
  measure: string
  view: 'cards' | 'table'
  compare: string[]
}

const SORTS: readonly LedgerSort[] = ['age', 'severity', 'duration']
export const MAX_COMPARE = 4
const list = (value: string | null) => (value ?? '').split(',').map(item => item.trim()).filter(Boolean)

export function readLedgerView(params: URLSearchParams): LedgerView {
  const sort = params.get('sort') as LedgerSort
  return {
    kinds: list(params.get('kind')),
    query: params.get('q') ?? '',
    metric: params.get('metric') ?? '',
    cause: params.get('cause') ?? '',
    sort: SORTS.includes(sort) ? sort : 'age',
    measure: params.get('measure') ?? '',
    view: params.get('view') === 'table' ? 'table' : 'cards',
    compare: [...new Set(list(params.get('compare')))].slice(0, MAX_COMPARE),
  }
}

export function ledgerViewParams(view: LedgerView, extra: Record<string, string | null> = {}): Record<string, string | null> {
  return {
    kind: view.kinds.join(',') || null,
    q: view.query || null,
    metric: view.metric || null,
    cause: view.cause || null,
    sort: view.sort === 'age' ? null : view.sort,
    measure: view.measure || null,
    view: view.view === 'cards' ? null : view.view,
    compare: view.compare.join(',') || null,
    ...extra,
  }
}

// The search box (q): every word must occur, folded, inside the id, a title, a
// region, a cause, a measure's metric or scope, or a participant. Orbcraft
// createScanSearch with its default fold (NFKD, marks removed, lower case), so that
// "quebec" finds Québec and a full-width "ＰＥＴＭ" finds PETM.
const values = (...texts: (string | undefined)[]) => texts.filter((text): text is string => Boolean(text))
export const ledgerSearchDocument = (event: ContentEvent): SearchDocument => ({ ref: event.ref, fields: {
  id: event.id,
  title: values(event.title.en, event.title.zh),
  regions: event.regions ?? [],
  causes: (event.causes ?? []).flatMap(cause => values(cause.label.en, cause.label.zh)),
  measures: (event.measures ?? []).flatMap(measure => values(measure.metric, measure.scope.en, measure.scope.zh)),
  participants: (event.participants ?? []).flatMap(participant => participant.label ? values(participant.label.en, participant.label.zh) : []),
} })
const searches = new WeakMap<readonly ContentEvent[], ScanSearch>()
/** Positions of the events that match the query, or null for an empty query. */
export function ledgerMatches(events: readonly ContentEvent[], query: string): Set<number> | null {
  if (!query.trim()) return null
  let search = searches.get(events)
  if (!search) searches.set(events, search = createScanSearch(events.map(ledgerSearchDocument)))
  return new Set(search.search(query, { limit: Infinity }).map(hit => hit.index))
}

export function filterLedger(events: readonly ContentEvent[], view: LedgerView): ContentEvent[] {
  const found = ledgerMatches(events, view.query)
  return events.filter((event, index) => {
    if (view.kinds.length && !view.kinds.includes(event.kind)) return false
    if (view.metric && ![...(event.measures ?? []), ...(event.recovery ?? [])].some(measure => measure.metric === view.metric)) return false
    if (view.cause && !(event.causes ?? []).some(cause => cause.status === view.cause)) return false
    return !found || found.has(index)
  })
}

export const comparisonsFor = (events: readonly ContentEvent[]) => ledgerComparisons(events)

/** Every measure of an event, grouped by metric, for the side-by-side table. */
export function measuresByMetric(event: ContentEvent): Map<string, Measure[]> {
  const groups = new Map<string, Measure[]>()
  for (const measure of [...(event.measures ?? []), ...(event.recovery ?? [])]) {
    const group = groups.get(measure.metric) ?? []
    group.push(measure)
    groups.set(measure.metric, group)
  }
  return groups
}

export function formatMeasure(measure: Measure, language: 'en' | 'zh'): string {
  const range = measure.low !== undefined || measure.high !== undefined
    ? `${measure.low ?? '…'}–${measure.high ?? '…'}` : ''
  const value = measure.value !== undefined ? String(measure.value) : ''
  const number = value && range ? `${value} (${range})` : value || range || String(measureValue(measure) ?? '')
  return `${number} ${measure.unit} · ${localized(measure.scope, language)}`
}

const csvCell = (value: unknown) => {
  const text = value === undefined || value === null ? '' : String(value)
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

/** One row per measure of the listed events; ages in Ma. */
export function ledgerCsv(events: readonly ContentEvent[]): string {
  const header = ['event_id', 'kind', 'title_en', 'title_zh', 'older_ma', 'younger_ma', 'age_basis', 'metric', 'value', 'low', 'high', 'unit', 'scope_en', 'method', 'claim_id']
  const rows = events.flatMap(event => {
    const base = [event.id, event.kind, event.title.en, event.title.zh, event.time.older / 1e6, event.time.younger / 1e6, event.time.basis]
    const measures = [...(event.measures ?? []), ...(event.recovery ?? [])]
    return measures.length
      ? measures.map(measure => [...base, measure.metric, measure.value, measure.low, measure.high, measure.unit, measure.scope.en, measure.method, measure.claimId])
      : [[...base, '', '', '', '', '', '', '', '']]
  })
  return [header, ...rows].map(row => row.map(csvCell).join(',')).join('\n') + '\n'
}

export { measureKey }
