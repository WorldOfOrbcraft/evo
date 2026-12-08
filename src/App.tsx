import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { useAppStore } from './store'
import { ErrorBoundary } from './components/common/ErrorBoundary'
import { AppShell } from './components/shell/AppShell'
import { buildRouteHash, parseRouteHash, type AppRoute } from './utils/routing'
import { useI18n } from './i18n'
import { isPbdbTaxonId } from './utils/pbdbIdentity.mjs'
import { PbdbWikipediaLinks } from './components/catalogue/PbdbWikipediaLinks'
import { isBackendConfigured } from './data-client/backendClient'
import { isNativeCore, isPagesPreview, isPreviewRouteLocked } from './config/pagesPreview'
import { PagesPreviewGate } from './components/common/PagesPreviewGate'
import { ReadingWindow } from './components/reading/ReadingWindow'
import './atlas-fullscreen.css'
import site from '../config/site.json'
import { prefetchApplicationDocuments } from 'virtual:evo-application-data'

// A lazily loaded route starts reading the documents its modules import, which
// would otherwise be requested one after another as those modules evaluate.
const ExplorerWorkspace = lazy(() => (prefetchApplicationDocuments(['registry/taxon-profiles~names.json', 'navigation/atlas-ontology.json', 'events~timeline.json', 'registry/package-registry.json', 'manifest-summary.json']), import('./components/explorer/ExplorerWorkspace'))
  .then((module) => ({ default: module.ExplorerWorkspace })))
const InformationPage = lazy(() => import('./components/reading/InformationPage')
  .then((module) => ({ default: module.InformationPage })))
const EventPage = lazy(() => (prefetchApplicationDocuments(['events~outline.json']), import('./components/catalog/EventPages'))
  .then((module) => ({ default: module.EventPage })))
const ExtinctionLedgerPage = lazy(() => import('./components/extinctions/ExtinctionLedgerPage')
  .then((module) => ({ default: module.ExtinctionLedgerPage })))
const ComparePage = lazy(() => import('./components/workbench/WorkbenchPages')
  .then((module) => ({ default: module.ComparePage })))
const LabPage = lazy(() => import('./components/workbench/WorkbenchPages')
  .then((module) => ({ default: module.LabPage })))
const ResearchHubPage = lazy(() => import('./components/pages/PortalPages')
  .then((module) => ({ default: module.ResearchHubPage })))

// Rendered after a routed page inside the same Suspense boundary, so its effect
// runs once the page itself has been committed.
function PageCommitted({ onCommit }: { onCommit: () => void }) {
  useEffect(() => { onCommit() }, [onCommit])
  return null
}

function RouteLoading() {
  const { t } = useI18n()
  return (
    <div style={{ minHeight: 'calc(100vh - var(--topbar-height))', display: 'grid', placeItems: 'center' }}>
      <span style={{ color: 'var(--color-text-faint)', font: '10px var(--font-mono)' }}>{t('Loading atlas module…').toUpperCase()}</span>
    </div>
  )
}

export default function App() {
  const { language, t } = useI18n()
  const [routeState, setRouteState] = useState(() => parseRouteHash(window.location.hash))
  const [comparisonOrigin, setComparisonOrigin] = useState<ReturnType<typeof parseRouteHash> | null>(null)
  const route = routeState.route
  const pbdbId = route === 'pbdb' ? routeState.params.get('id') : null
  const exploring = route === 'explore' || route === 'home'
  const [explorerRoute, setExplorerRoute] = useState(exploring ? routeState : { route: 'home' as const, params: new URLSearchParams() })
  if (exploring && explorerRoute !== routeState) setExplorerRoute(routeState)
  const previewLocked = isPreviewRouteLocked(
    route,
    routeState.params,
    isPagesPreview,
    isNativeCore && isBackendConfigured(),
  )
  const extinctionBoard = route === 'extinctions' && !previewLocked
  // A page opened directly (a reading route or the ledger) is shown before the
  // map and tree behind it start loading, so its documents do not share the
  // network and main thread with theirs; the map then loads as before.
  const [mapReleased, setMapReleased] = useState(exploring || previewLocked)
  const releaseMap = useCallback(() => {
    requestAnimationFrame(() => setTimeout(() => setMapReleased(true), 0))
  }, [])
  if (!mapReleased && (exploring || previewLocked)) setMapReleased(true)
  const loadIntervals = useAppStore((s) => s.loadIntervals)

  useEffect(() => {
    loadIntervals()
  }, [loadIntervals])

  useEffect(() => {
    const id = routeState.params.get('id')
    if (route !== 'taxa' || !id) return

    const intentAtRequest = useAppStore.getState().selectionIntentVersion
    let active = true
    void import('./services/catalogProfiles').then(({ getTaxonProfile }) => {
      if (!active || useAppStore.getState().selectionIntentVersion !== intentAtRequest) return
      const treeNodeId = getTaxonProfile(id)?.treeNodeId
      if (treeNodeId) useAppStore.getState().selectNode(treeNodeId)
    })
    return () => { active = false }
  }, [route, routeState.params])

  useEffect(() => {
    const handleHashChange = () => {
      const next = parseRouteHash(window.location.hash)
      if (next.route !== 'compare') setComparisonOrigin(null)
      setRouteState(next)
    }
    window.addEventListener('hashchange', handleHashChange)
    return () => window.removeEventListener('hashchange', handleHashChange)
  }, [])

  useEffect(() => {
    const labels: Record<AppRoute, string> = {
      home: language === 'zh' ? '古地图与物种树 — Evo Atlas' : 'Paleomap and species tree — Evo Atlas',
      catalog: 'Catalog — Evo Atlas',
      registry: 'Catalogue taxon — Evo Atlas',
      pbdb: 'PBDB taxon — Evo Atlas',
      explore: 'Explore — Evo Atlas',
      research: 'Research — Evo Atlas',
      info: language === 'zh' ? '资料与方法 — Evo Atlas' : 'Information and methods — Evo Atlas',
      taxa: 'Taxon — Evo Atlas',
      events: 'Event — Evo Atlas',
      extinctions: language === 'zh' ? '灭绝结算 — Evo Atlas' : 'Extinction ledger — Evo Atlas',
      stories: 'Stories — Evo Atlas',
      compare: 'Compare — Evo Atlas',
      lab: 'Data Lab — Evo Atlas',
    }
    let cancelled = false
    const fallbackDescription = 'Explore deep-time evolution through linked fossil occurrences, reconstructed coordinates, geological intervals and evolutionary hypotheses.'
    const applyMetadata = (entityTitle: string | null, descriptionSource: string) => {
      if (cancelled) return
      const description = t(descriptionSource)
      const canonical = site.applicationUrl
      const title = entityTitle ? `${entityTitle} — Evo Atlas` : t(labels[route])
      document.title = title
      document.querySelector<HTMLMetaElement>('meta[name="description"]')?.setAttribute('content', description)
      document.querySelector<HTMLMetaElement>('meta[property="og:title"]')?.setAttribute('content', title)
      document.querySelector<HTMLMetaElement>('meta[property="og:description"]')?.setAttribute('content', description)
      document.querySelector<HTMLMetaElement>('meta[property="og:url"]')?.setAttribute('content', canonical)
      document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.setAttribute('href', canonical)
    }

    const id = routeState.params.get('id')
    if (route === 'stories') {
      applyMetadata(language === 'zh' ? '专题暂时下线' : 'Topics are temporarily offline', fallbackDescription)
    } else if (id && (route === 'taxa' || route === 'events')) {
      applyMetadata(null, fallbackDescription)
      void Promise.all([import('./services/catalogProfiles'), route === 'events' ? import('./services/eventOutline') : null]).then(([{ getTaxonProfile }, outlines]) => {
        const profile = route === 'taxa' ? getTaxonProfile(id) : null
        const event = outlines?.getEventOutline(id) ?? null
        const entityTitle = profile?.scientificName ?? (event ? (language === 'zh' ? event.titleZh : event.title) : null)
        const description = profile?.readerSections?.find(section => section.id === 'reading-introduction')?.text[language] ?? profile?.overview ?? event?.summary ?? fallbackDescription
        applyMetadata(entityTitle, description)
      })
    } else {
      applyMetadata(null, route === 'home' && !routeState.params.size ? language === 'zh' ? '浏览古大陆、物种树与有来源的化石记录。' : 'Explore reconstructed continents, the species tree and source-linked fossil records.' : fallbackDescription)
    }
    return () => { cancelled = true }
  }, [language, route, routeState.params, t])

  const navigate = useCallback((nextRoute: AppRoute, params: Record<string, string> = {}) => {
    const current = parseRouteHash(window.location.hash)
    // Reading a chapter's scene updates the persistent map beside the article.
    if (nextRoute === 'explore' && current.route !== 'home' && current.route !== 'explore') {
      setExplorerRoute({ route: 'home', params: new URLSearchParams(params) })
      return
    }
    const nextHash = buildRouteHash(nextRoute, params)
    if (nextHash === window.location.hash) return
    if (nextRoute === 'compare' && current.route !== 'compare') {
      setComparisonOrigin(current.route === 'home' || current.route === 'explore' ? null : current)
    }
    window.location.hash = nextHash
  }, [])

  let page
  if (previewLocked) page = <PagesPreviewGate />
  else if (exploring) page = null
  else if (route === 'catalog') page = <section style={{ padding: 24 }}>
    <h1>{language === 'zh' ? '类群与物种' : 'Groups and species'}</h1>
    <p>{language === 'zh' ? '在物种树中选择名称，查看 Wikipedia 条目。' : 'Select a name in the species tree to open its Wikipedia article.'}</p>
    <button type="button" onClick={() => navigate('home', { view: 'tree' })}>{language === 'zh' ? '打开物种树' : 'Open species tree'}</button>
  </section>
  else if (isPbdbTaxonId(pbdbId)) page = <section style={{ padding: 24 }}>
    <h1>{language === 'zh' ? '古生物数据库记录' : 'Paleobiology Database record'}</h1>
    <p><code>PBDB {pbdbId}</code></p>
    <a href={`https://paleobiodb.org/data1.2/taxa/single.json?id=${encodeURIComponent(pbdbId)}`} target="_blank" rel="noopener noreferrer">
      {language === 'zh' ? '查看 PBDB 原始分类记录（JSON）' : 'Open the original PBDB taxon record (JSON)'}
    </a>
    <PbdbWikipediaLinks key={pbdbId} id={pbdbId} zh={language === 'zh'} />
    <p><button type="button" onClick={() => navigate('home', { view: 'tree' })}>{language === 'zh' ? '打开物种树' : 'Open species tree'}</button></p>
  </section>
  else if (route === 'registry' || route === 'taxa' || route === 'pbdb') page = <section style={{ padding: 24 }}>
    <h1>{language === 'zh' ? '节点页面暂时下线' : 'Node pages are temporarily offline'}</h1>
    <p>{language === 'zh' ? '请在物种树中点击名称，查看 Wikipedia 原文链接。' : 'Select a name in the species tree to open its original Wikipedia article link.'}</p>
    <button type="button" onClick={() => navigate('home', { view: 'tree' })}>{language === 'zh' ? '打开物种树' : 'Open species tree'}</button>
  </section>
  else if (route === 'research') page = <ResearchHubPage onNavigate={navigate} />
  else if (route === 'info') page = <InformationPage params={routeState.params} onNavigate={navigate} />
  else if (route === 'events') page = <EventPage id={routeState.params.get('id')} onNavigate={navigate} />
  else if (route === 'stories') page = <section style={{ padding: 24 }}>
    <h1>{language === 'zh' ? '专题暂时下线' : 'Topics are temporarily offline'}</h1>
    <button type="button" onClick={() => navigate('home')}>{language === 'zh' ? '返回古地图' : 'Return to the map'}</button>
  </section>
  else if (route === 'compare') page = <ComparePage params={routeState.params} onNavigate={navigate} />
  else if (route === 'lab') page = <LabPage params={routeState.params} onNavigate={navigate} />
  else page = null
  const nothingToShowFirst = !mapReleased && !page && !extinctionBoard
  useEffect(() => { if (nothingToShowFirst) releaseMap() }, [nothingToShowFirst, releaseMap])
  if (page && !mapReleased) page = <>{page}<PageCommitted onCommit={releaseMap} /></>

  return (
    <ErrorBoundary>
      <AppShell route={route} onNavigate={navigate} immersive focused>
          <div className="atlas-reading-workspace">
            <div className="atlas-reading-map" hidden={extinctionBoard}><Suspense fallback={<RouteLoading />}>{!previewLocked && (mapReleased ? <ExplorerWorkspace params={explorerRoute.params} syncRoute={exploring} /> : <RouteLoading />)}</Suspense></div>
            {extinctionBoard && <Suspense fallback={<RouteLoading />}>
              <ExtinctionLedgerPage params={routeState.params} />
              {!mapReleased && <PageCommitted onCommit={releaseMap} />}
            </Suspense>}
            <ReadingWindow routeKey={buildRouteHash(route, Object.fromEntries(routeState.params))} page={page}
              closeLabel={route === 'compare' && comparisonOrigin ? language === 'zh' ? '关闭比较，回到原文' : 'Close comparison and return to the article' : undefined}
              onClose={() => route === 'compare' && comparisonOrigin
                ? navigate(comparisonOrigin.route, Object.fromEntries(comparisonOrigin.params))
                : navigate('home')} />
          </div>
      </AppShell>
    </ErrorBoundary>
  )
}
