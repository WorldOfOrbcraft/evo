import { lazy, Suspense, useEffect, useState } from 'react'
import { eventOutlines, getEventOutline, type EventOutline } from '../../services/eventOutline'
import { eventEvidence, eventEvidenceLoaded, loadEventEvidence, type EventEvidence } from '../../services/eventEvidence'
import type { AppRoute } from '../../utils/routing'
import type { ReferenceRecord } from '../../types'
import { useI18n } from '../../i18n'
import './CatalogPages.css'
import { NodeReadingSections } from '../reading/NodeReadingSections'
import readings from '../../services/eventReadings.json'

const supplementaryReadings = new Map(Object.entries(readings))

// The events directory and an event's heading come from the event outlines
// (events~outline.json); an event's observations, uncertainty and sources wait
// for its full record (events~evidence.json), which is read when an event opens.
// The local trees need the taxon profiles and navigation tree, so they load
// after the heading has been shown.
const LocalTreePanel = lazy(() => import('../tree/LocalTreePanel').then(module => ({ default: module.LocalTreePanel })))

interface EventPageProps {
  id: string | null
  onNavigate: (route: AppRoute, params?: Record<string, string>) => void
}

function formatAge(age: number, present = 'Present'): string {
  if (age === 0) return present
  if (age >= 1000) return `${(age / 1000).toFixed(2)} Ga`
  if (age < 1) return `${Math.round(age * 1000)} ka`
  return `${Number.isInteger(age) ? age : age.toFixed(1)} Ma`
}

function ReferenceList({ records }: { records: ReferenceRecord[] }) {
  const { t } = useI18n()
  return (
    <div className="reference-list">
      {records.map((reference, index) => (
        <a key={reference.id} href={reference.url} target="_blank" rel="noreferrer">
          <span>{String(index + 1).padStart(2, '0')}</span>
          <div>
            <strong>{reference.title}</strong>
            <small>{Array.isArray(reference.authors) ? reference.authors.join('; ') : reference.authors} · {reference.publishedYear ?? t('n.d.')}{reference.version ? ` · v${reference.version}` : ''}{reference.accessedAt ? ` · ${t('accessed {date}', { date: reference.accessedAt })}` : ''}{reference.doi ? ` · DOI ${reference.doi}` : ''}</small>
          </div>
          {reference.url && <i>↗</i>}
        </a>
      ))}
    </div>
  )
}

export function EventPage({ id, onNavigate }: EventPageProps) {
  const outline = getEventOutline(id)
  if (!outline) return <EventDirectory onNavigate={onNavigate} />
  return <EventRecord outline={outline} onNavigate={onNavigate} />
}

function EventRecord({ outline: event, onNavigate }: { outline: EventOutline; onNavigate: EventPageProps['onNavigate'] }) {
  const { language, t } = useI18n()
  const [evidenceState, setEvidenceState] = useState<'loading' | 'ready' | 'error'>(() => eventEvidenceLoaded() ? 'ready' : 'loading')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (eventEvidenceLoaded()) return
    let active = true
    loadEventEvidence().then(() => { if (active) setEvidenceState('ready') }, () => { if (active) setEvidenceState('error') })
    return () => { active = false }
  }, [attempt])
  const evidence = evidenceState === 'ready' ? eventEvidence(event) : null
  const midpoint = (event.startAge + event.endAge) / 2

  return (
    <main className="catalog-page event-page">
      <header className="catalog-hero event-hero">
        <div className="catalog-hero__meta">
          <span>{t('Event / {category}', { category: t(event.category) })}</span>
        </div>
        <h1>{language === 'zh' ? event.titleZh : event.title}</h1>
        <div className="event-range"><strong>{formatAge(event.startAge, t('Present'))}</strong><span>→</span><strong>{formatAge(event.endAge, t('Present'))}</strong></div>
        <p className="catalog-dek">{language === 'zh' ? event.summaryZh ?? t(event.summary) : event.summary}</p>
        <div className="catalog-actions">
          <button className="button button--primary" onClick={() => onNavigate('explore', {
            age: midpoint.toFixed(2),
            older: event.startAge.toFixed(2),
            younger: event.endAge.toFixed(2),
            view: 'map',
            event: event.id,
          })}>{t('Open time state')}</button>
          <button className="button button--ghost" onClick={() => onNavigate('compare', { event: event.id })}>{t('Compare windows')}</button>
          {event.settlement && <button className="button button--ghost" onClick={() => onNavigate('extinctions', { id: event.id })}>
            {language === 'zh' ? '查看灭绝结算' : 'View extinction settlement'}
          </button>}
        </div>
      </header>

      <section className="event-context-grid">
        <article><span>{t('Regions')}</span><p>{event.regions.map((item) => t(item)).join(' · ')}</p></article>
        <article><span>{t('Affected branches')}</span><p>{event.clades.map((item) => t(item)).join(' · ')}</p></article>
      </section>
      {event.clades.length > 0 && <Suspense fallback={null}>{event.clades.map(clade => <LocalTreePanel key={clade} nodeId={clade} />)}</Suspense>}

      <div className="catalog-body catalog-body--wide">
        <div className="catalog-content">
          {evidence ? <EventEvidenceSections evidence={evidence} />
            : <section className="catalog-section" aria-busy={evidenceState === 'loading'}>
              {evidenceState === 'error'
                ? <p role="alert">{language === 'zh' ? '证据与来源暂时无法读取。' : 'The evidence and sources could not be loaded.'} <button type="button" className="text-action" onClick={() => { setEvidenceState('loading'); setAttempt(value => value + 1) }}>{language === 'zh' ? '重试' : 'Retry'}</button></p>
                : <p role="status">{language === 'zh' ? '正在读取证据与来源…' : 'Loading evidence and sources…'}</p>}
            </section>}
        </div>
      </div>
    </main>
  )
}

function EventEvidenceSections({ evidence: { event, claims, references: getReferences, claimStatementZh } }: { evidence: EventEvidence }) {
  const { language, t } = useI18n()
  const references = getReferences(event.referenceIds)
  const reading = supplementaryReadings.get(event.id)
  return <>
    <section className="catalog-section">
      <span className="section-label">{t('01 / Observations')}</span>
      <h2>{language === 'zh' ? '记录中保存了什么' : 'What the record preserves'}</h2>
      {!event.readerSections?.length && <div className="statement-grid">
        {event.evidenceItems.map((item, index) => <article key={item.statement}><span>{index + 1}</span><p>{t(item.statement)}</p></article>)}
      </div>}
      <NodeReadingSections sections={event.readerSections?.length ? event.readerSections : claims.filter(claim => claim.claimKind === 'scientific').map(claim => ({id: claim.id, topic: claim.claimType, text: {en: claim.statement, zh: claimStatementZh(claim.statement) ?? t(claim.statement)}, sourceIds: claim.referenceLinks.map(link => link.referenceId), context: [language === 'zh' ? claim.confidenceRationaleZh : claim.confidenceRationale].filter(Boolean), contextLanguage: language}))} sources={event.readerSources?.length ? event.readerSources : getReferences([...event.referenceIds, ...claims.flatMap(claim => claim.referenceLinks.map(link => link.referenceId))])} language={language} />
    </section>
    {reading && <section className="catalog-section">
      <h2>{language === 'zh' ? '证据细读' : 'A closer look at the evidence'}</h2>
      <NodeReadingSections sections={reading.sections} sources={reading.sources} language={language} />
    </section>}
    <section className="catalog-section">
      <span className="section-label">{t('02 / Uncertainty')}</span>
      <h2>{language === 'zh' ? '这些变化怎样解释' : 'How are these changes explained?'}</h2>
      <div className="uncertainty-list">
        {event.uncertaintyItems.map((item) => <p key={item.statement}>{t(item.statement)}</p>)}
      </div>
    </section>
    <section className="catalog-section">
      <span className="section-label">{t('03 / Sources')}</span>
      <h2>{t('Reference ledger')}</h2>
      <ReferenceList records={references} />
    </section>
  </>
}

function EventDirectory({ onNavigate }: { onNavigate: EventPageProps['onNavigate'] }) {
  const { language, t } = useI18n()
  return (
    <main className="catalog-page directory-page">
      <header className="directory-hero">
        <span className="section-label">{t('Event catalog / 4.567 Ga—Present')}</span>
        <h1>{t('Turning points in Earth and life.')}</h1>
        <p>{language === 'zh' ? '从环境变化、化石材料与新结构的出现，认识地球和生命历史中的转折。' : 'Follow environmental changes, fossil material and new structures through turning points in Earth and life.'}</p>
      </header>
      <div className="event-directory">
        {eventOutlines.map((event, index) => (
          <button key={event.id} onClick={() => onNavigate('events', { id: event.id })}>
            <span className="event-directory__index">{String(index + 1).padStart(2, '0')}</span>
            <div><small>{t(event.category)}</small><h2>{language === 'zh' ? event.titleZh : event.title}</h2><p>{language === 'zh' ? event.summaryZh ?? t(event.summary) : event.summary}</p></div>
            <strong>{formatAge(event.startAge, t('Present'))}</strong>
            <i>→</i>
          </button>
        ))}
      </div>
    </main>
  )
}
