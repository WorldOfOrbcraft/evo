import { useEffect, useId, useMemo, useState } from 'react'
import { formatTime, localized, summarizeCauses } from '@dajiaohuang/orbcraft/content'
import type { ContentEvent } from '@dajiaohuang/orbcraft/content'
import { evoWorld } from '../../../config/evo-world.mjs'
import { extinctionTimeUnit, ledgerCatalogue } from '../../services/extinctions'
import { buildRouteHash } from '../../utils/routing'
import { comparisonsFor, formatMeasure, ledgerCsv, MAX_COMPARE, measuresByMetric, type LedgerView } from './ledgerView'

type Language = 'en' | 'zh'
type Change = Record<string, string | null>
const registry = evoWorld.registry
const kindLabel = (kind: string, language: Language) => {
  const label = registry.eventKinds.get(kind)?.label
  return label ? localized(label, language) : kind
}
const metricLabel = (metric: string, language: Language) => {
  const label = registry.metrics.get(metric)?.label
  return label ? localized(label, language) : metric
}
const STATUS: Record<string, { en: string; zh: string }> = {
  leading: { en: 'Leading hypothesis', zh: '主流假说' },
  contributing: { en: 'Contributing factor', zh: '促成因素' },
  contested: { en: 'Contested hypothesis', zh: '有争议的假说' },
}

/** Filters, sorting, comparison and layout; every control writes the route hash. */
export function LedgerToolbar({ view, events, shown, language, onChange }: {
  view: LedgerView; events: readonly ContentEvent[]; shown: number; language: Language; onChange: (change: Change) => void
}) {
  const zh = language === 'zh'
  const id = useId()
  const kinds = useMemo(() => [...new Set(events.map(event => event.kind))], [events])
  const metrics = useMemo(() => [...new Set(events.flatMap(event => [...(event.measures ?? []), ...(event.recovery ?? [])].map(measure => measure.metric)))], [events])
  const comparisons = useMemo(() => comparisonsFor(events).filter(item => item.count > 1), [events])
  // The search box commits after a pause so typing does not rewrite history on every key.
  const [query, setQuery] = useState(view.query)
  useEffect(() => setQuery(view.query), [view.query])
  useEffect(() => {
    if (query === view.query) return
    const timer = setTimeout(() => onChange({ q: query || null }), 300)
    return () => clearTimeout(timer)
  }, [query, view.query, onChange])
  const toggleKind = (kind: string) => {
    const next = view.kinds.includes(kind) ? view.kinds.filter(item => item !== kind) : [...view.kinds, kind]
    onChange({ kind: next.join(',') || null })
  }
  const filtered = view.kinds.length || view.query || view.metric || view.cause
  return <form className="ledger-toolbar" role="search" aria-label={zh ? '筛选与排序' : 'Filter and sort'} onSubmit={event => event.preventDefault()}>
    <label className="ledger-search">
      <span>{zh ? '搜索' : 'Search'}</span>
      <input type="search" value={query} onChange={event => setQuery(event.target.value)}
        placeholder={zh ? '事件、地区、类群或成因' : 'Event, region, taxon or cause'} />
    </label>
    <fieldset className="ledger-kinds">
      <legend>{zh ? '事件类型' : 'Event type'}</legend>
      {kinds.map(kind => <label key={kind}>
        <input type="checkbox" checked={view.kinds.includes(kind)} onChange={() => toggleKind(kind)} />
        <span>{kindLabel(kind, language)}</span>
      </label>)}
    </fieldset>
    <label>
      <span>{zh ? '量度' : 'Measure'}</span>
      <select value={view.metric} onChange={event => onChange({ metric: event.target.value || null })}>
        <option value="">{zh ? '全部' : 'Any'}</option>
        {metrics.map(metric => <option key={metric} value={metric}>{metricLabel(metric, language)}</option>)}
      </select>
    </label>
    <label>
      <span>{zh ? '成因' : 'Cause'}</span>
      <select value={view.cause} onChange={event => onChange({ cause: event.target.value || null })}>
        <option value="">{zh ? '全部' : 'Any'}</option>
        {Object.entries(STATUS).map(([status, label]) => <option key={status} value={status}>{label[language]}</option>)}
      </select>
    </label>
    <label>
      <span>{zh ? '排序' : 'Sort'}</span>
      <select value={view.sort} onChange={event => onChange({ sort: event.target.value === 'age' ? null : event.target.value })}>
        <option value="age">{zh ? '年代' : 'Age'}</option>
        <option value="severity">{zh ? '严重程度（所选口径）' : 'Severity (selected measure)'}</option>
        <option value="duration">{zh ? '时间窗跨度' : 'Time window span'}</option>
      </select>
    </label>
    <label className="ledger-comparison">
      <span>{zh ? '比较口径' : 'Compare by'}</span>
      <select value={view.measure} onChange={event => onChange({ measure: event.target.value || null })}>
        <option value="">{zh ? '默认（Sepkoski 海洋属）' : 'Default (Sepkoski marine genera)'}</option>
        {comparisons.map(item => <option key={item.key} value={item.key}>
          {metricLabel(item.metric, language)} · {localized(item.scope, language)} ({item.count})
        </option>)}
      </select>
    </label>
    <div className="ledger-layout-switch" role="group" aria-labelledby={id}>
      <span id={id}>{zh ? '布局' : 'Layout'}</span>
      <button type="button" aria-pressed={view.view === 'cards'} onClick={() => onChange({ view: null })}>{zh ? '卡片' : 'Cards'}</button>
      <button type="button" aria-pressed={view.view === 'table'} onClick={() => onChange({ view: 'table' })}>{zh ? '表格' : 'Table'}</button>
    </div>
    <p className="ledger-count" role="status" aria-live="polite">
      {zh ? `显示 ${shown} / ${events.length} 条` : `Showing ${shown} of ${events.length}`}
      {filtered ? <> · <button type="button" className="ledger-link" onClick={() => onChange({ kind: null, q: null, metric: null, cause: null })}>{zh ? '清除筛选' : 'Clear filters'}</button></> : null}
    </p>
  </form>
}

export function CompareToggle({ event, view, language, onChange }: {
  event: ContentEvent; view: LedgerView; language: Language; onChange: (change: Change) => void
}) {
  const zh = language === 'zh'
  const active = view.compare.includes(event.id)
  const full = !active && view.compare.length >= MAX_COMPARE
  return <button type="button" className="ledger-compare-toggle" aria-pressed={active} disabled={full}
    title={full ? zh ? `最多并排比较 ${MAX_COMPARE} 个事件` : `Compare up to ${MAX_COMPARE} events` : undefined}
    onClick={() => onChange({ compare: (active ? view.compare.filter(id => id !== event.id) : [...view.compare, event.id]).join(',') || null })}>
    {active ? zh ? '移出对比' : 'Remove from comparison' : zh ? '加入对比' : 'Add to comparison'}
  </button>
}

/** Side-by-side table of up to four events: age, context, every measure by metric, causes. */
export function LedgerCompare({ ids, language, onChange }: { ids: readonly string[]; language: Language; onChange: (change: Change) => void }) {
  const zh = language === 'zh'
  const events = ids.map(id => ledgerCatalogue.find(event => event.id === id)).filter((event): event is ContentEvent => Boolean(event))
  if (!events.length) return null
  const grouped = events.map(measuresByMetric)
  const metrics = [...new Set(grouped.flatMap(group => [...group.keys()]))]
  const unitName = (event: ContentEvent) => { const unit = extinctionTimeUnit(event); return unit ? zh ? unit.namZh ?? unit.nam : unit.nam : '—' }
  return <section className="ledger-compare" aria-label={zh ? '事件并排对比' : 'Events side by side'}>
    <header className="extinction-header">
      <h2>{zh ? '并排对比' : 'Side by side'}</h2>
      <button type="button" className="ledger-link" onClick={() => onChange({ compare: null })}>{zh ? '清空对比' : 'Clear comparison'}</button>
    </header>
    <p className="extinction-method-note">{zh
      ? '同一行的数值只有在口径（数据集、分类层级、地区）相同时才可直接比较；口径写在每个数值后。'
      : 'Values in one row are directly comparable only when their scope (dataset, taxonomic level, region) matches; each value names its scope.'}</p>
    <div className="ledger-compare-scroll" tabIndex={0}>
      <table>
        <thead><tr>
          <th scope="col">{zh ? '项目' : 'Field'}</th>
          {events.map(event => <th scope="col" key={event.id}>
            <a href={buildRouteHash('extinctions', { id: event.id, compare: ids.join(',') })}>{localized(event.title, language)}</a>
          </th>)}
        </tr></thead>
        <tbody>
          <tr><th scope="row">{zh ? '类型' : 'Type'}</th>{events.map(event => <td key={event.id}>{kindLabel(event.kind, language)}</td>)}</tr>
          <tr><th scope="row">{zh ? '年代' : 'Age'}</th>{events.map(event => <td key={event.id}>{formatTime(event.time, evoWorld.time, { language })}</td>)}</tr>
          <tr><th scope="row">{zh ? '地层背景' : 'Stratigraphic context'}</th>{events.map(event => <td key={event.id}>{unitName(event)}</td>)}</tr>
          {metrics.map(metric => <tr key={metric}>
            <th scope="row">{metricLabel(metric, language)}</th>
            {grouped.map((group, index) => <td key={events[index].id}>
              {group.get(metric)?.map((measure, item) => <div key={item}>{formatMeasure(measure, language)}</div>) ?? '—'}
            </td>)}
          </tr>)}
          <tr><th scope="row">{zh ? '成因假说' : 'Causal hypotheses'}</th>{events.map(event => <td key={event.id}>
            {summarizeCauses(event).map(({ hypothesis, supports, contradicts }) => <div key={hypothesis.id}>
              {localized(hypothesis.label, language)} · {STATUS[hypothesis.status]?.[language] ?? hypothesis.status}
              {' '}<small>({zh ? `支持 ${supports}，反对 ${contradicts}` : `${supports} for, ${contradicts} against`})</small>
            </div>)}
            {!event.causes?.length && '—'}
          </td>)}</tr>
          <tr><th scope="row">{zh ? '证据条目' : 'Claims'}</th>{events.map(event => <td key={event.id}>{event.claims.length}</td>)}</tr>
        </tbody>
      </table>
    </div>
  </section>
}

interface PackEntry { id: string; version: string; url: string; sha256: string }

/** Download links for the content packs with their SHA-256, plus the visible rows as CSV. */
export function LedgerData({ events, language }: { events: readonly ContentEvent[]; language: Language }) {
  const zh = language === 'zh'
  const [packs, setPacks] = useState<PackEntry[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (!open || packs) return
    const controller = new AbortController()
    fetch('/evo/deployment.json', { signal: controller.signal })
      .then(response => response.ok ? response.json() : Promise.reject(new Error(String(response.status))))
      .then(deployment => setPacks(deployment.contentPacks ?? []))
      .catch(error => { if (error.name !== 'AbortError') setFailed(true) })
    return () => controller.abort()
  }, [open, packs])
  const csv = useMemo(() => open ? URL.createObjectURL(new Blob([ledgerCsv(events)], { type: 'text/csv;charset=utf-8' })) : null, [events, open])
  useEffect(() => () => { if (csv) URL.revokeObjectURL(csv) }, [csv])
  return <details className="ledger-data" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>{zh ? '数据下载与校验和' : 'Data downloads and checksums'}</summary>
    <p className="extinction-method-note">{zh
      ? '内容包遵循 Orbcraft 内容包格式（CC BY 4.0），声明 Evo 的地球世界实例。下载后可用 SHA-256 校验文件完整性。'
      : 'Content packs use the Orbcraft content-pack format (CC BY 4.0) and declare Evo’s Earth world instance. Verify a download with its SHA-256.'}</p>
    {failed && <p role="alert">{zh ? '部署清单暂时无法读取。' : 'The deployment manifest could not be read.'}</p>}
    {packs && <table className="ledger-data-table">
      <thead><tr><th scope="col">{zh ? '内容包' : 'Pack'}</th><th scope="col">{zh ? '版本' : 'Version'}</th><th scope="col">SHA-256</th></tr></thead>
      <tbody>{packs.map(pack => <tr key={pack.id}>
        <td><a href={pack.url} download>{pack.id}.json</a></td>
        <td>{pack.version}</td>
        <td><code>{pack.sha256}</code></td>
      </tr>)}</tbody>
    </table>}
    {csv && <p><a href={csv} download="evo-ledger.csv">{zh ? `下载当前筛选的 ${events.length} 个事件（CSV，每个量度一行）` : `Download the ${events.length} listed events (CSV, one row per measure)`}</a></p>}
    <p><a href="/evo/deployment.json">deployment.json</a>{' · '}<a href="/evo/application-data-snapshot/index.json">{zh ? '应用数据快照索引' : 'Application-data snapshot index'}</a></p>
  </details>
}
