import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { formatTime, ledgerComparisons, localized, measureKey, parseRef } from '@dajiaohuang/orbcraft/content'
import type { ClaimIndex, ContentEvent, Measure } from '@dajiaohuang/orbcraft/content'
import type { EventLedgerState } from '@dajiaohuang/orbcraft/react/content'
import { evoWorld } from '../../../config/evo-world.mjs'
import { EventLedger, EvidenceList } from '@dajiaohuang/orbcraft/react/content'
import { StateMessage } from '@dajiaohuang/orbcraft/react/ui'
import { useI18n } from '../../i18n'
import { eventOfClaim, extinctionCatalogue, extinctionScene, extinctionTimeUnit, ledgerCatalogue, ledgerRelations, loadEventEvidence } from '../../services/extinctions'
import { LedgerCompare, LedgerData, LedgerToolbar, CompareToggle } from './LedgerControls'
import { filterLedger, ledgerViewParams, readLedgerView } from './ledgerView'
import { buildRouteHash } from '../../utils/routing'
import './ExtinctionLedgerPage.css'

// Site search over the ledger's events (GlobalSearch imports this chunk for it).
export { searchLedgerEvents } from '../../services/ledgerSiteSearch'

const comparison = extinctionCatalogue.flatMap(event => event.measures ?? [])
  .find(item => item.scope.en === 'Marine genera (Sepkoski 1996 compilation)')
const durationZh = evoWorld.registry.metrics.get('duration')?.label.zh
const methodZh: Record<string, string> = {
  'Approximate observed absence from successor assemblage': '后续组合中未见的近似比例',
  'Sepkoski (1996), as tabulated by Bond & Grasby (2017), Table 2, column a': 'Sepkoski（1996）汇编，见 Bond 与 Grasby（2017）表 2 的 a 列',
  'Correlated fossil turnover horizons': '化石更替层位对比',
  'Published taxon-range compilation': '已发表的类群化石延限汇编',
  'Nonparametric age–depth model; mean and interquartile range': '非参数年龄—深度模型的均值和四分位区间',
  'Nonparametric age–depth model; median and interquartile range': '非参数年龄—深度模型的中位数和四分位区间',
  'Background-extinction correction and clustered rarefaction': '校正背景灭绝和聚集损失的稀释法',
  'U–Pb ash-bed brackets; published 60 ± 48 ka': '铀铅法测定火山灰上下界，论文报告为 60 ± 48 千年',
  'Review synthesis of trophic complexity and diversity': '营养结构复杂度与多样性综述',
  'Fossil-data meta-analysis; abstract and Fig. 4': '化石数据荟萃分析，见摘要与图 4',
  'Approximate section-level biostratigraphic duration': '当地剖面生物地层给出的近似时长',
  'Faunal series against a dated, regional stratigraphic record': '以区域地层定年对照动物群序列',
  'Published range across deep-sea assemblages': '研究报告的深海化石组合范围',
  'Taxon inventory summarized in Svenning et al., Table 1': 'Svenning 等表 1 的类群清单',
}

function localizeMeasure(item: Measure): Measure {
  return { ...item, metric: evoWorld.registry.metrics.get(item.metric)?.label.zh ?? item.metric, method: item.method && (methodZh[item.method] ?? item.method) }
}

const localizeEvent = (event: ContentEvent): ContentEvent => ({
  ...event,
  measures: event.measures?.map(localizeMeasure),
  recovery: event.recovery?.map(localizeMeasure),
  phases: event.phases?.map(phase => ({ ...phase, measures: phase.measures?.map(localizeMeasure) })),
})

function EventLinks({ event, zh }: { event: ContentEvent; zh: boolean }) {
  const unit = extinctionTimeUnit(event)
  const stratigraphy = unit?.baseBoundary
  const unitName = zh ? unit?.namZh ?? unit?.nam : unit?.nam
  return <>
    {unitName && <p className="extinction-stratigraphy">
      {event.boundary && stratigraphy ? <>
        {zh ? '关联界线 · ' : 'Boundary · '}
        <a href={stratigraphy.sourceUrl} target="_blank" rel="noreferrer">
          {unitName}{zh ? '底界' : ' base'}
        </a>
        {' · '}{stratigraphy.approximate ? '~' : ''}{stratigraphy.valueMa}
        {stratigraphy.uncertaintyMa === null ? '' : ` ± ${stratigraphy.uncertaintyMa}`} Ma
        {' · '}{stratigraphy.definitionType === 'unratified' ? zh ? 'GSSP 未批准' : 'GSSP unratified' : stratigraphy.definitionType}
      </> : <>{zh ? '地层背景 · ' : 'Stratigraphic context · '}{unitName}</>}
    </p>}
    <div className="extinction-actions">
      <a href={extinctionScene(event, 'map')}>{zh ? '跳到古地图' : 'Jump to paleomap'}</a>
      <a href={extinctionScene(event, 'tree')}>{zh ? '跳到物种树' : 'Jump to species tree'}</a>
    </div>
  </>
}

function EventLimits({ event, zh }: { event: ContentEvent; zh: boolean }) {
  const losses = event.measures?.filter(measure => measure.unit === '%') ?? []
  const gaps = [
    !losses.length && (zh ? '损失比例' : 'loss percentage'),
    !event.measures?.some(measure => measure.metric === 'duration' || measure.metric === durationZh) && (zh ? '灭绝时长' : 'extinction duration'),
    !event.recovery?.length && (zh ? '恢复时间' : 'recovery time'),
    !event.causes?.length && (zh ? '成因证据链' : 'causal evidence'),
  ].filter(Boolean)
  return <div className="extinction-limits">
    {event.time.basis === 'editorial-window' && <small>{zh ? '年代为图集定位窗口。' : 'The age is an atlas placement window.'}</small>}
    {event.time.basis === 'stratigraphic' && event.time.older === event.time.younger &&
      <small>{zh ? '显示单点年代，整个事件可跨越多个层位。' : 'The displayed point anchors an event that can span several horizons.'}</small>}
    {losses.some(measure => measure.low === undefined && measure.high === undefined) &&
      <small>{zh ? '部分百分比为点估计，现有引文未提供区间。' : 'Some percentages are point estimates whose cited sources give no interval.'}</small>}
    {gaps.length > 0 && <small>{zh ? '本看板未收录' : 'Unquantified or unassessed here: '}{gaps.join(zh ? '、' : ', ')}{zh ? '。' : '.'}</small>}
  </div>
}

// Cards rendered in the first commit and added per frame after it: more than a desktop
// first screen holds (two rows of four), so later rows arrive below the fold.
const LEDGER_ROWS_PER_FRAME = 12

export function ExtinctionLedgerPage({ params }: { params: URLSearchParams }) {
  const { language } = useI18n()
  const zh = language === 'zh'
  const id = params.get('id'), claimId = params.get('claim')
  const view = useMemo(() => readLedgerView(params), [params])
  const visible = useMemo(() => filterLedger(ledgerCatalogue, view), [view])
  const selected = ledgerCatalogue.find(event => event.id === id)
  const detail = useRef<HTMLElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  // The URL keeps the English measure key; the Chinese board compares the localized one.
  const english = view.measure ? visible.flatMap(event => event.measures ?? []).find(item => measureKey(item) === view.measure) : comparison
  const localeComparison = english && measureKey(zh ? localizeMeasure(english) : english)
  const route = (changes: Record<string, string | null>, push = false) => {
    const hash = buildRouteHash('extinctions', { ...ledgerViewParams(view, { id, claim: claimId }), ...changes })
    if (push) window.location.hash = hash
    else window.location.replace(hash)
  }
  const events = useMemo(() => zh ? visible.map(localizeEvent) : visible, [visible, zh])
  // The route keeps the sort order, the comparison and the layout; the ledger shows them
  // and reports a change through onStateChange. Without a measure in the route the ledger
  // compares by the default measure, or by the first comparable one when that is filtered out.
  const shownComparison = localeComparison ?? ledgerComparisons(events)[0]?.key ?? null
  const onLedgerChange = (state: EventLedgerState) => {
    const picked = state.comparison === shownComparison ? undefined
      : visible.flatMap(event => event.measures ?? []).find(item => measureKey(zh ? localizeMeasure(item) : item) === state.comparison)
    route({ sort: state.sort === 'age' ? null : state.sort, view: state.view === 'cards' ? null : state.view,
      measure: picked ? measureKey(picked) : view.measure || null })
  }
  // An event's claims and sources arrive with its evidence chunk; until then the panel says so.
  const [evidence, setEvidence] = useState<{ id: string; index?: ClaimIndex; failed?: boolean } | null>(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!selected) return
    let current = true
    loadEventEvidence(selected.id).then(index => current && setEvidence({ id: selected.id, index }),
      () => current && setEvidence({ id: selected.id, failed: true }))
    return () => { current = false }
  }, [selected, attempt])
  const selectedEvidence = evidence && selected && evidence.id === selected.id ? evidence : null
  // A selection from a timeline marker, card or measure citation opens the same evidence panel.
  useEffect(() => {
    if (selected) {
      detail.current?.scrollIntoView({ block: 'start' })
      detail.current?.focus({ preventScroll: true })
    } else heading.current?.focus({ preventScroll: true })
  }, [selected, claimId])

  const viewParams = useMemo(() => ledgerViewParams(view), [view])
  const claimLink = useCallback((measureClaimId: string) => {
    const eventId = eventOfClaim(measureClaimId)
    return eventId ? <a className="extinction-citation" href={buildRouteHash('extinctions', { ...viewParams, id: eventId, claim: measureClaimId })}>
      {zh ? '引文' : 'Citation'}
    </a> : null
  }, [viewParams, zh])
  const claimOrder = claimId && selected?.claims.includes(claimId)
    ? [claimId, ...selected.claims.filter(id => id !== claimId)]
    : selected?.claims ?? []

  return <main className="extinction-workspace">
    <div className="extinction-layout">
      <header className="extinction-header">
        <h1 ref={heading} tabIndex={-1}>{zh ? '灭绝结算看板' : 'Extinction ledger'}</h1>
        <a href={buildRouteHash('home')}>{zh ? '返回古地图' : 'Back to the paleomap'}</a>
      </header>
      <p className="extinction-method-note">{zh
        ? '按年代浏览灭绝及相关的地球系统事件（辐射、气候、火山、撞击、缺氧），或在相同类群、统计口径与单位内比较严重程度。地区记录和全局估计各有适用范围。'
        : 'Browse extinctions and related Earth-system events (radiations, climate, volcanism, impacts, anoxia) by age, or compare severity within a shared taxonomic group, sampling scope and unit.'}</p>

      <LedgerToolbar view={view} events={ledgerCatalogue} shown={visible.length} language={language} onChange={changes => route(changes)} />
      {view.compare.length > 0 && <LedgerCompare ids={view.compare} language={language} onChange={changes => route(changes)} />}

      {selected && <section className="extinction-detail" ref={detail} tabIndex={-1} aria-label={zh ? '事件证据' : 'Event evidence'}>
        <header className="extinction-header">
          <h2>{localized(selected.title, language)}</h2>
          <a href={buildRouteHash('extinctions', ledgerViewParams(view))}>{zh ? '关闭证据' : 'Close evidence'}</a>
        </header>
        <p>{formatTime(selected.time, evoWorld.time, { language })}{selected.time.uncertaintyLevel === '2sigma' ? ' · 2σ' : ''}</p>
        <EventLinks event={selected} zh={zh} />
        <CompareToggle event={selected} view={view} language={language} onChange={changes => route(changes)} />
        {selected.phases && <ul className="extinction-phase-links">
          {selected.phases.map(phase => <li key={phase.id}>
            <a href={extinctionScene(selected, 'map', (phase.time.older + phase.time.younger) / 2)}>{localized(phase.label, language)}</a>
          </li>)}
        </ul>}
        {selected.participants?.length ? <ul className="extinction-participants">
          {selected.participants.map(participant => {
            const role = participant.role === 'survivor' ? zh ? '幸存' : 'Surviving'
              : participant.role === 'radiated' ? zh ? '辐射' : 'Radiating' : zh ? '受影响' : 'Affected'
            const taxonId = parseRef(participant.ref)?.id
            return <li key={participant.ref}>
              {role}{' · '}
              <a href={buildRouteHash('pbdb', { id: `txn:${taxonId}` })}>{localized(participant.label, language)}</a>
            </li>
          })}
        </ul> : null}
        <EventLimits event={selected} zh={zh} />
        <RelatedEvents event={selected} view={view} zh={zh} />
        <h3>{zh ? '证据与出处' : 'Evidence and sources'}</h3>
        {selectedEvidence?.index ? <EvidenceList claimIds={claimOrder} index={selectedEvidence.index} language={language} />
          : selectedEvidence?.failed ? <StateMessage kind="error" className="extinction-evidence-status"
            action={<button type="button" className="ledger-link" onClick={() => setAttempt(value => value + 1)}>{zh ? '重试' : 'Try again'}</button>}>
            {zh ? '证据与出处未能载入。' : 'The evidence and sources could not be loaded.'}
          </StateMessage>
          : <StateMessage kind="loading" className="extinction-evidence-status">{zh ? '正在载入证据与出处…' : 'Loading the evidence and sources…'}</StateMessage>}
      </section>}

      {events.length ? <EventLedger events={events} language={language} progressive={LEDGER_ROWS_PER_FRAME}
        sort={view.sort} view={view.view} comparison={shownComparison} onStateChange={onLedgerChange} selected={selected?.id}
        controls={false}
        labels={{ sortDuration: zh ? '时间窗跨度' : 'Time window span' }}
        onSelect={event => route({ id: event.id, claim: null }, true)}
        renderClaim={claimLink}
        renderActions={event => <>
          <EventLinks event={event} zh={zh} />
          <CompareToggle event={event} view={view} language={language} onChange={changes => route(changes)} />
          <EventLimits event={event} zh={zh} />
        </>}
      /> : <StateMessage kind="empty" className="extinction-empty">{zh ? '没有符合筛选条件的事件。' : 'No events match these filters.'}</StateMessage>}
      <LedgerData events={visible} language={language} />
    </div>
  </main>
}

/** Reviewed relations of one event, both directions, each with its evidence claim. */
function RelatedEvents({ event, view, zh }: { event: ContentEvent, view: ReturnType<typeof readLedgerView>, zh: boolean }) {
  const items = ledgerRelations.flatMap(relation => {
    const outward = relation.from === event.ref, inward = relation.to === event.ref
    if (!outward && !inward) return []
    const type = evoWorld.registry.relationTypes.get(relation.type)
    const label = outward ? type?.label : type?.inverse?.label ?? type?.label
    const other = ledgerCatalogue.find(item => item.ref === (outward ? relation.to : relation.from))
    return other ? [{ id: relation.id, label: label ? localized(label, zh ? 'zh' : 'en') : relation.type, other, claim: relation.claims[0], holder: outward ? event.id : other.id }] : []
  })
  if (!items.length) return null
  return <>
    <h3>{zh ? '相关事件' : 'Related events'}</h3>
    <ul className="extinction-related">
      {items.map(item => <li key={item.id}>
        {item.label}{' · '}
        <a href={buildRouteHash('extinctions', { ...ledgerViewParams(view), id: item.other.id, claim: null })}>{localized(item.other.title, zh ? 'zh' : 'en')}</a>
        {item.claim && <>{' · '}<a href={buildRouteHash('extinctions', { ...ledgerViewParams(view), id: item.holder, claim: item.claim })}>{zh ? '依据' : 'Evidence'}</a></>}
      </li>)}
    </ul>
  </>
}
