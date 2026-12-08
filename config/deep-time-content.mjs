// Reviewed deep-time events and additions to the extinction ledger.
//
// config/content/deep-time-events.json holds entries that passed the 2026-12
// review: every number carries a citation with a verbatim quote and a locator
// that a separate checker re-read in the source. This module turns them into
// Orbcraft content: sources, claims, events (extinctions join the ledger pack,
// the other kinds form the Earth-system events pack), additions to existing
// ledger events and event-to-event relations.
import reviewed from './content/deep-time-events.json' with { type: 'json' }
import { fromMa, makeRef } from '@dajiaohuang/orbcraft/content'

const slug = text => text.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

/** Source ids are `<first author>-<year>`, suffixed when two works share them. */
const sourcesByDoi = new Map()
const usedIds = new Set()
/** Sources already in a pack are reused by DOI instead of being listed twice. */
export function registerSources(sources) {
  for (const source of sources) {
    usedIds.add(source.id)
    if (source.doi) sourcesByDoi.set(source.doi.toLowerCase(), { ...source, existing: true })
  }
}

export function sourceFor(cite) {
  const key = cite.doi?.toLowerCase() ?? cite.url
  const existing = sourcesByDoi.get(key)
  if (existing) return existing
  const author = slug((cite.authors ?? 'source').split(/[ ,&]/)[0])
  let id = `${author}-${cite.year ?? 'nd'}`
  for (let index = 2; usedIds.has(id); index++) id = `${author}-${cite.year ?? 'nd'}-${index}`
  usedIds.add(id)
  const source = { id, title: cite.title, ...(cite.authors ? { authors: cite.authors } : {}), ...(cite.year ? { year: cite.year } : {}),
    ...(cite.doi ? { doi: cite.doi, url: 'https://doi.org/' + encodeURI(cite.doi) } : { url: cite.url }) }
  sourcesByDoi.set(key, source)
  return source
}

export function linkFor(cite, relation = 'supports') {
  const locator = cite.locator.trim()
  const table = locator.match(/^Table\s+(\S+)$/i)
  const figure = locator.match(/^Fig(?:ure|\.)?\s*(\S+)$/i)
  return { sourceId: sourceFor(cite).id, relation, ...(table ? { table: table[1] } : figure ? { figure: figure[1] } : { pages: locator.replace(/^pp?\.\s*/, '') }),
    ...(cite.quote ? { quote: cite.quote } : {}) }
}

const LEVELS = new Set(['2sigma', '1sigma', '95%'])
export function timeOf(time) {
  const level = LEVELS.has(time.uncertaintyLevel) ? time.uncertaintyLevel : 'unstated'
  return fromMa(time.olderMa, time.youngerMa ?? time.olderMa, time.basis, {
    ...(time.olderUncertaintyMa === undefined ? {} : { olderUncertainty: fromMa(time.olderUncertaintyMa).older, uncertaintyLevel: level }),
    ...(time.youngerUncertaintyMa === undefined ? {} : { youngerUncertainty: fromMa(time.youngerUncertaintyMa).older, uncertaintyLevel: level }),
  })
}

const claimKey = (eventId, local) => `claim:event:${eventId}:${local}`

/** Claims, measures and hypotheses of one reviewed entry, bound to its event. */
export function entryContent(entry, subject) {
  const claims = []
  const add = (id, en, zh, links, nature = 'scientific') => claims.push({ id: claimKey(entry.id, id), subject, statement: { en, zh }, links, nature, confidence: 'medium' })
  for (const fact of entry.facts ?? []) add(fact.id, fact.en, fact.zh, fact.cites.map(cite => linkFor(cite)))
  if (entry.time?.cite && entry.dating) add(entry.dating.id, entry.dating.en, entry.dating.zh, [linkFor(entry.time.cite)])
  const measure = item => ({ metric: item.metric, scope: item.scope, ...(item.value === undefined ? {} : { value: item.value }),
    ...(item.low === undefined ? {} : { low: item.low }), ...(item.high === undefined ? {} : { high: item.high }),
    unit: item.unit, method: item.method, claimId: claimKey(entry.id, item.factId) })
  const causes = (entry.causes ?? []).map(cause => {
    const links = [...(cause.supports ?? []).map(cite => linkFor(cite)), ...(cause.contradicts ?? []).map(cite => linkFor(cite, 'contradicts'))]
    add('cause-' + cause.id, cause.en, cause.zh, links)
    claims.at(-1).confidence = cause.status === 'contested' ? 'contested' : 'medium'
    return { id: cause.id, label: { en: cause.label?.en ?? cause.en, zh: cause.label?.zh ?? cause.zh }, status: cause.status, claims: links }
  })
  return {
    claims,
    measures: (entry.measures ?? []).filter(item => item.metric !== 'recovery-time').map(measure),
    recovery: (entry.measures ?? []).filter(item => item.metric === 'recovery-time').map(measure),
    causes,
  }
}

export const deepTimeEntries = reviewed.entries
export const deepTimeAdditions = reviewed.additions ?? []
export const deepTimeRelations = reviewed.relations ?? []
export const reviewedSources = () => [...sourcesByDoi.values()].filter(source => !source.existing)
/** Every source (existing or new) by id, for packs that cite existing sources too. */
export const sourceById = id => [...sourcesByDoi.values()].find(source => source.id === id)
export { claimKey, makeRef }
