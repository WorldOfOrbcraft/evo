import { lazy, Suspense, useCallback, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { projectionNames, qualityPresets, type QualityPreset } from '@dajiaohuang/orbcraft'
import { pickMapPath } from '@dajiaohuang/orbcraft/overlays'
import { MapPopup } from '@dajiaohuang/orbcraft/react/popup'
import { mountMapView, resizeViewportCanvas, type MapViewFrame } from '@dajiaohuang/orbcraft/view'
import { doubleTapZoom, rotateGesture } from '@dajiaohuang/orbcraft/view/interact'
import { Generation } from '@dajiaohuang/orbcraft/render/worker'
import type { MapViewState } from '../../types'
import type { RuntimePaleotopographyCollection, RuntimePaleotopographyFrame } from '../../data-client/types'
import { ATLAS_ZOOM_LIMITS, MAP_PROJECTIONS, createMapProjection, loadMapProjection, mapCameraModel, normalizeMapView, type MapProjectionId } from '../../utils/mapProjection'
import { fromLegacyView, toLegacyView } from '@dajiaohuang/orbcraft/adapters'
import { PaleoButton, ProjectionSelect, ZoomControls, type ProjectionOption } from '@dajiaohuang/orbcraft/react/map-ui'
import { chooseEpoch } from '@dajiaohuang/orbcraft/paleo/navigation'
import { projectionGroupOf } from '@dajiaohuang/orbcraft/projections/catalog'
import type { CoordinateMode } from '../../utils/spatial'
import type { MapGuidesHandle } from './MapGuides'
import { useI18n } from '../../i18n'
import { PaleotopographyLayer } from './PaleotopographyLayer'
import { TerrainDivider } from './TerrainDivider'
import type { MapPoint, MapShape } from './mapScene'
import './ProjectedMap.css'
import { MapGeometryPathCache } from '@dajiaohuang/orbcraft/canvas'
import { paintMapGeometry } from '../../utils/mapVectorRendering'
import { NO_POINT_HITS, paintMapPoints, type PointHits } from '../../utils/mapCanvasPoints'
import { useMapVectorWorker } from '../../hooks/useMapVectorWorker'

// The scale bar, graticule labels and distance measurement load when a reader turns one on.
const MapGuides = lazy(() => import('./MapGuides'))
// The SVG relief export (its own worker, Orbcraft's reliefSvg and terrainCells) loads when a PaleoDEM grid is shown and the reader opens the controls.
const PaleoReliefExport = lazy(() => import('./PaleoReliefExport'))

const PROJECTION_LABELS: Record<MapProjectionId, string> = {
  'equal-earth': 'Equal Earth (equal-area)',
  mollweide: 'Mollweide (equal-area)',
  'interrupted-mollweide': 'Interrupted Mollweide (equal-area, lobes over the continents)',
  'interrupted-homolosine': 'Goode homolosine, interrupted (equal-area, lobes)',
  'interrupted-boggs': 'Boggs eumorphic, interrupted (equal-area, lobes)',
  'azimuthal-equal-area': 'Lambert azimuthal equal-area (poles, hemispheres)',
  stereographic: 'Stereographic (conformal, poles)',
  orthographic: 'Orthographic globe',
  'natural-earth': 'Natural Earth (compromise)',
  mercator: 'Mercator',
}

interface Props {
  timeInteracting?: boolean
  projectionId: MapProjectionId
  view: MapViewState
  onViewChange: (view: MapViewState) => void
  /** Resolves once the projection (a lazily loaded one included) is shown. */
  onProjectionChange: (projection: MapProjectionId) => Promise<void>
  panelsVisible: boolean
  onTogglePanels: () => void
  shapes: MapShape[]
  observations: MapPoint[]
  nodePoints?: MapPoint[]
  onSelect: (point: MapPoint) => void
  terrain?: { collection: RuntimePaleotopographyCollection; frame: RuntimePaleotopographyFrame }
  /** A second PaleoDEM frame drawn on the right of a draggable divider, the first on the left. */
  compareTerrain?: { collection: RuntimePaleotopographyCollection; frame: RuntimePaleotopographyFrame }
  onTerrainStatus: (status: 'loading' | 'ready' | 'error', error?: string) => void
  /** For the measurement's source line: the CAO2024 frame shown, the requested age and the fossils' coordinates. */
  reconstruction: { frameAgeMa: number | null; requestedAgeMa: number; coordinateMode: CoordinateMode }
}

interface ShapeHit { path: Path2D; shape: MapShape; line: boolean; fill: boolean; width: number }

const NO_NODE_POINTS: MapPoint[] = []
const HOME_CAMERA = { longitude: 0, latitude: 0, zoom: 2 }
const INITIAL_SIZE = { width: 1, height: 1 }

function sameView(left: MapViewState, right: MapViewState) {
  return left.zoom === right.zoom && left.center[0] === right.center[0] && left.center[1] === right.center[1]
    && (left.bearing ?? 0) === (right.bearing ?? 0)
}

/** Whether two cameras produce the same controls: the centre readout and the zoom-limit buttons. */
function sameControls(left: MapViewState, right: MapViewState) {
  return left.center[0].toFixed(2) === right.center[0].toFixed(2) && left.center[1].toFixed(2) === right.center[1].toFixed(2)
    && (left.zoom >= ATLAS_ZOOM_LIMITS.max) === (right.zoom >= ATLAS_ZOOM_LIMITS.max)
    && (left.zoom <= ATLAS_ZOOM_LIMITS.min) === (right.zoom <= ATLAS_ZOOM_LIMITS.min)
}

/** Paths projected on the main thread, valid for one projection snapshot. */
interface MainVectors {
  cache: MapGeometryPathCache
  projection: MapViewFrame['projection']
  projectionId: MapProjectionId
  camera: MapViewState
  size: MapViewFrame['viewport']
}

export function ProjectedMap({ timeInteracting = false, projectionId, view, onViewChange, onProjectionChange, panelsVisible, onTogglePanels, shapes, observations, nodePoints = NO_NODE_POINTS, onSelect, terrain, compareTerrain, onTerrainStatus, reconstruction }: Props) {
  const { t, number, language } = useI18n()
  // The projection picker (Orbcraft's ProjectionSelect): the map's choices in the catalogue's groups, named in the
  // reader's language, each loading its module when chosen; it announces loading and failure itself.
  const projectionChoices = useMemo(() => MAP_PROJECTIONS.map((id): ProjectionOption & { id: MapProjectionId } => ({
    id, name: { en: t(PROJECTION_LABELS[id]), zh: t(PROJECTION_LABELS[id]) }, group: projectionGroupOf(projectionNames.find(name => name.id === id)!), load: () => loadMapProjection(id),
  })), [t])
  // The zoom buttons (Orbcraft's ZoomControls) move the map's view by half a level, as before.
  const zoomTarget = { zoomBy: (delta: number) => updateView({ ...cameraRef.current, zoom: cameraRef.current.zoom + delta }) }
  const hostRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [display, setDisplay] = useState({ camera: view, size: INITIAL_SIZE, interacting: false })
  const { camera, size, interacting } = display
  const displayRef = useRef(display)
  const [qualityPreset, setQualityPreset] = useState<QualityPreset>('balanced')
  const quality = qualityPresets[qualityPreset]
  const mapViewRef = useRef<ReturnType<typeof mountMapView> | null>(null)
  const cameraRef = useRef(view)
  const [tooltip, setTooltip] = useState<{ x: number; y: number; label: string } | null>(null)
  const hitsRef = useRef<{ points: PointHits; shapes: ShapeHit[] }>({ points: NO_POINT_HITS, shapes: [] })
  const mainVectors = useRef<MainVectors | null>(null)
  const hoverSequence = useRef(new Generation())
  const hasTerrain = Boolean(terrain)
  const [split, setSplit] = useState(50)
  // The export is offered only while the shown PaleoDEM frame is loaded: no button without data.
  const [terrainStatus, setTerrainStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const handleTerrainStatus = useCallback((status: 'loading' | 'ready' | 'error', error?: string) => {
    setTerrainStatus(status)
    onTerrainStatus(status, error)
  }, [onTerrainStatus])
  const [guides, setGuides] = useState({ scale: false, measure: false })
  const guidesRef = useRef<MapGuidesHandle | null>(null)
  const lastFrame = useRef<MapViewFrame | null>(null)
  const connectGuides = useCallback((handle: MapGuidesHandle | null) => { guidesRef.current = handle }, [])
  const latestFrame = useCallback(() => lastFrame.current, [])
  const vectorWorker = useMapVectorWorker(!hasTerrain, (frame, snapshot) => {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) { frame.bitmap.close(); return false }
    resizeViewportCanvas(canvas, { viewport: snapshot.size, pixelRatio: snapshot.ratio })
    context.resetTransform()
    context.clearRect(0, 0, canvas.width, canvas.height)
    context.drawImage(frame.bitmap, 0, 0); frame.bitmap.close()
    context.setTransform(snapshot.ratio, 0, 0, snapshot.ratio, 0, 0)
    const projection = createMapProjection(snapshot.projectionId, snapshot.camera, snapshot.size)
    const points = paintMapPoints(context, projection, snapshot.size, snapshot.observations, snapshot.nodePoints)
    hitsRef.current = { points, shapes: [] }
    return true
  })

  function updateView(next: MapViewState) {
    cameraRef.current = normalizeMapView(next, projectionId)
    mapViewRef.current?.setCamera(fromLegacyView(cameraRef.current))
    onViewChange(cameraRef.current)
  }

  const drawFrame = useEffectEvent((frame: MapViewFrame) => {
    const canvas = canvasRef.current
    const { viewport: size, pixelRatio: ratio, interacting } = frame
    if (!canvas || size.width < 2 || size.height < 2) return
    lastFrame.current = frame
    guidesRef.current?.draw(frame)
    const camera = toLegacyView(frame.camera, { clearBearing: true })
    const last = displayRef.current
    // The terrain layer repaints from the exact camera. Without it React only
    // renders the controls, which change far less often than the camera does.
    const cameraShown = hasTerrain ? sameView(last.camera, camera) : sameControls(last.camera, camera)
    if (!cameraShown || last.interacting !== interacting || last.size.width !== size.width || last.size.height !== size.height) {
      displayRef.current = { camera, size, interacting }
      setDisplay(displayRef.current)
    }
    const preview = interacting || timeInteracting
    if (vectorWorker.active) {
      mainVectors.current = null
      vectorWorker.render({ camera, projectionId, size, ratio, preview, shapes, observations, nodePoints })
      return
    }
    const context = canvas.getContext('2d')
    if (!context) return
    // Every frame brings a new projection object. Keeping the first one for an
    // unchanged view lets repaints at rest reuse the paths already projected.
    let vectors = mainVectors.current
    if (!vectors || vectors.projectionId !== projectionId || !sameView(vectors.camera, camera)
      || vectors.size.width !== size.width || vectors.size.height !== size.height) {
      vectors = { cache: vectors?.cache ?? new MapGeometryPathCache(), projection: frame.projection, projectionId, camera, size }
      mainVectors.current = vectors
    }
    const { projection } = vectors
    const geometry = paintMapGeometry(context, shapes, projection, size, ratio, preview ? Math.ceil(camera.zoom) : null, hasTerrain, vectors.cache)
    const points = paintMapPoints(context, projection, size, observations, nodePoints)
    hitsRef.current = { points, shapes: geometry.hits.map(hit => {
      const shape = shapes[hit.index]
      return { path: hit.path, shape, line: true, fill: Boolean(shape.fill), width: shape.width }
    }) }
  })

  function hitAt(x: number, y: number): { point?: MapPoint; label: string } | null {
    const point = hitsRef.current.points.pick([x, y])
    if (point) return { point, label: point.label }
    const context = canvasRef.current?.getContext('2d')
    if (!context) return null
    const hit = pickMapPath(context, hitsRef.current.shapes, [x, y], 6)
    return hit && hit.shape.label ? { label: hit.shape.label, point: hit.shape.point } : null
  }

  const mapState = useEffectEvent(() => ({
    camera: fromLegacyView(cameraRef.current),
    projection: projectionId,
    cameras: mapCameraModel(projectionId),
    zoomLimits: ATLAS_ZOOM_LIMITS,
    precision: 0.7,
    pixelRatio: quality.pixelRatio,
    homeCamera: HOME_CAMERA,
    refineDelayMs: 140,
    wheelSensitivity: .002,
    pinchWheelSensitivity: .01,
    wheelMaxDelta: 240,
    zoomStep: .5,
    pickTravelLimit: 4,
    keyboardRefineDelayMs: 0,
  }))
  const commitCamera = useEffectEvent((next: MapViewFrame['camera']) => {
    cameraRef.current = toLegacyView(next, { clearBearing: true })
    onViewChange(cameraRef.current)
  })
  const measuring = useEffectEvent(() => guides.measure)
  const pick = useEffectEvent(([x, y]: [number, number]) => {
    if (guides.measure && guidesRef.current?.pick([x, y])) return
    const point = hitAt(x, y)?.point
    if (point) onSelect(point)
    else if (vectorWorker.active) {
      void vectorWorker.hit(x, y).then(shape => {
        if (shape?.point) onSelect(shape.point)
      })
    }
  })
  const hover = useEffectEvent((pixel: [number, number] | null) => {
    const sequence = hoverSequence.current.bump()
    if (!pixel) { setTooltip(null); return }
    const [x, y] = pixel
    const hit = hitAt(x, y)
    setTooltip(hit ? { x, y, label: hit.label } : null)
    if (!hit && vectorWorker.active) void vectorWorker.hit(x, y, true).then(shape => {
      if (!hoverSequence.current.isCurrent(sequence)) return
      setTooltip(shape?.label ? { x, y, label: shape.label } : null)
    })
  })
  useLayoutEffect(() => {
    const host = hostRef.current
    const input = canvasRef.current
    if (!host || !input) return
    const sequence = hoverSequence.current
    // mountMapView's gestures (drag, pinch, wheel, keys, tap) plus, since 0.26, a double tap or double click that zooms in
    // one level about the pointer (Shift: out), and inertia after a flick; prefers-reduced-motion turns the animated
    // zoom and the inertia off. Not while the measuring tool takes clicks: two quick clicks there are two positions.
    const doubleTap = doubleTapZoom()
    const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
    const controller = mountMapView(host, {
      input,
      getState: () => mapState(),
      // Asked before mountMapView's own: the map turns with two fingers that twist, Alt + drag, or Shift + left/right
      // (Shift + up: north up), and a double tap zooms.
      gestures: [rotateGesture(), { ...doubleTap, up: (event, context) => measuring() ? undefined : doubleTap.up?.(event, context) }],
      inertia: reducedMotion() ? false : {},
      reducedMotion,
      render: (frame) => drawFrame(frame),
      onCameraChange(next) {
        cameraRef.current = toLegacyView(next, { clearBearing: true })
      },
      onCameraCommit: next => commitCamera(next),
      onInteractionChange: active => { if (active) hover(null) },
      onPick: pixel => pick(pixel),
      onHover: pixel => hover(pixel),
    })
    mapViewRef.current = controller
    return () => {
      controller.dispose()
      mapViewRef.current = null
      sequence.bump()
    }
  }, [])
  useLayoutEffect(() => {
    const next = normalizeMapView(view, projectionId)
    if (!sameView(next, cameraRef.current)) {
      cameraRef.current = next
      mapViewRef.current?.setCamera(fromLegacyView(next))
    }
  }, [view, projectionId])
  useLayoutEffect(() => {
    // Enabling terrain needs the exact camera at once, not the coarser one the controls were given.
    if (!hasTerrain || sameView(displayRef.current.camera, cameraRef.current)) return
    displayRef.current = { ...displayRef.current, camera: cameraRef.current }
    setDisplay(displayRef.current)
  }, [hasTerrain])
  useLayoutEffect(() => {
    if (!hasTerrain) setTerrainStatus('loading')
  }, [hasTerrain])
  useLayoutEffect(() => {
    mapViewRef.current?.invalidate()
  }, [projectionId, shapes, timeInteracting, observations, nodePoints, hasTerrain, vectorWorker.active, quality])

  return <div className="projected-map">
    <div className="projected-map__viewport" ref={hostRef}>
    {terrain && <div className="projected-map__terrain-side" style={compareTerrain ? { clipPath: `inset(0 ${100 - split}% 0 0)` } : undefined}>
      <PaleotopographyLayer
        collection={terrain.collection} frame={terrain.frame} projectionId={projectionId}
        camera={camera} viewport={size} interacting={interacting || timeInteracting} quality={quality} onStatus={handleTerrainStatus}
      />
    </div>}
    {terrain && compareTerrain && <div className="projected-map__terrain-side" style={{ clipPath: `inset(0 0 0 ${split}%)` }}>
      <PaleotopographyLayer
        collection={compareTerrain.collection} frame={compareTerrain.frame} projectionId={projectionId}
        camera={camera} viewport={size} interacting={interacting || timeInteracting} quality={quality}
      />
    </div>}
    {terrain && compareTerrain && <TerrainDivider split={split} onSplit={setSplit}
      left={`${terrain.frame.archiveNominalAgeMa} Ma`} right={`${compareTerrain.frame.archiveNominalAgeMa} Ma`}
      label={language === 'zh' ? '古地形对比分隔线' : 'Palaeo-terrain comparison divider'} />}
    <canvas
      ref={canvasRef} className="projected-map__vectors" tabIndex={0} role="application"
      aria-label={t('Interactive map: drag to change the view centre; twist two fingers or Alt-drag to turn it; arrow keys pan, plus/minus zoom, Shift with left/right turns, Shift with up turns north up, Home resets.')}
    />
    {(guides.scale || guides.measure) && <Suspense fallback={null}><MapGuides scale={guides.scale} measure={guides.measure} projectionId={projectionId}
      frameAgeMa={reconstruction.frameAgeMa} requestedAgeMa={reconstruction.requestedAgeMa} coordinateMode={reconstruction.coordinateMode}
      connect={connectGuides} lastFrame={latestFrame} /></Suspense>}
    {tooltip && <MapPopup anchor={[tooltip.x, tooltip.y]} viewport={size}
      options={{ placement: 'top', gap: 12 }} role="tooltip" className="projected-map__tooltip">
      {tooltip.label}
    </MapPopup>}
    </div>
    <details className="map-controls-window">
    <summary>{t('Map projection')} · {language === 'zh' ? '古地球' : 'Palaeo Earth'} · + / −</summary>
    <div className="projected-map__controls">
      <ProjectionSelect choices={projectionChoices} value={projectionId} language={language}
        onChange={choice => { void onProjectionChange(choice.id) }}
        labels={{ projection: t('Map projection'), loading: t('Loading projection…'), failed: t('The projection could not be loaded; the map keeps its current projection.') }} />
      <fieldset className="projected-map__guides">
        <legend>{t('Map guides')}</legend>
        <label><input type="checkbox" checked={guides.scale} onChange={(event) => setGuides(current => ({ ...current, scale: event.target.checked }))} /> {t('Scale bar and graticule labels')}</label>
        <label><input type="checkbox" checked={guides.measure} onChange={(event) => setGuides(current => ({ ...current, measure: event.target.checked }))} /> {t('Measure distance')}</label>
      </fieldset>
      <label>{t('Rendering quality')}<select value={qualityPreset} onChange={(event) => setQualityPreset(event.target.value as QualityPreset)}>
        <option value="performance">{t('Performance')}</option>
        <option value="balanced">{t('Balanced')}</option>
        <option value="quality">{t('High quality')}</option>
      </select></label>
      <div className="projected-map__zoom">
        <ZoomControls controller={zoomTarget} step={.5} zoom={camera.zoom} limits={ATLAS_ZOOM_LIMITS} orientation="horizontal"
          labels={{ group: language === 'zh' ? '缩放' : 'Zoom', in: t('Zoom in'), out: t('Zoom out') }} />
        <button type="button" onClick={() => updateView(toLegacyView(HOME_CAMERA, { clearBearing: true }))}>{t('Reset view')}</button>
        <button type="button" aria-pressed={panelsVisible} onClick={onTogglePanels}>{t(panelsVisible ? 'Hide map panels' : 'Show map panels')}</button>
      </div>
      <PaleoAtlasEntry language={language === 'zh' ? 'zh' : 'en'} requestedAgeMa={reconstruction.requestedAgeMa} />
      {terrain && terrainStatus === 'ready' && <Suspense fallback={null}>
        <PaleoReliefExport collection={terrain.collection} frame={terrain.frame} requestedAgeMa={reconstruction.requestedAgeMa}
          projectionId={projectionId} camera={camera} viewport={size} interacting={interacting || timeInteracting} />
      </Suspense>}
      <output data-testid="map-view-centre">{t('View centre')}: {number(Number(camera.center[0].toFixed(2)))}°, {number(Number(camera.center[1].toFixed(2)))}°</output>
      <small>{language === 'zh' ? '单指拖动 · 双指或触摸板捏合缩放' : 'Drag to pan · pinch with two fingers or a trackpad to zoom'}</small>
    </div>
    </details>
  </div>
}

/** Opens the standalone atlas at the closest model frame and says how well it fits. The map age, fossils
 * and routes are not changed. Ages in the 80 ka to 5 Ma gap or beyond 540 Ma open an edge frame, labelled. */
function PaleoAtlasEntry({ language, requestedAgeMa }: { language: 'zh' | 'en'; requestedAgeMa: number }) {
  const choice = chooseEpoch(requestedAgeMa * 1e6, { series: ['scotese', 'paleomist'] })
  const zh = language === 'zh'
  return <>
    <PaleoButton className="projected-map__paleo" lang={language}
      baseUrl={import.meta.env.VITE_ORBCRAFT_PALEO_BASE || 'https://worldoforbcraft.github.io/packs/paleo/'}
      worker={() => new Worker(new URL('../../workers/earthAtlas.worker.ts', import.meta.url), { type: 'module' })}
      series={choice.series as 'scotese' | 'paleomist'} yearsBP={choice.yearsBP}
      initialNotice={choice.notice[language]} title={choice.detail[language]}>
      {zh ? '古地球图集 · 冰期、古湖与陆桥' : 'Palaeo atlas · ice ages, ancient lakes & land bridges'}
    </PaleoButton>
    {choice.notice[language] && <small role="note">{choice.notice[language]}</small>}
  </>
}
