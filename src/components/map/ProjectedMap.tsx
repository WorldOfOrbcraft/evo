import { useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { qualityPresets, type QualityPreset } from '@dajiaohuang/orbcraft'
import { fromLegacyView, toLegacyView } from '@dajiaohuang/orbcraft/adapters'
import { pickMapPath, pickScreenPoint } from '@dajiaohuang/orbcraft/overlays'
import { MapPopup } from '@dajiaohuang/orbcraft/react'
import { mountMapView, resizeViewportCanvas, type MapViewFrame } from '@dajiaohuang/orbcraft/view'
import type { MapViewState } from '../../types'
import type { FossilMarkerMode } from '../../store/mapSlice'
import type { RuntimePaleotopographyCollection, RuntimePaleotopographyFrame } from '../../data-client/types'
import { ATLAS_ZOOM_LIMITS, createMapProjection, normalizeMapView, type MapProjectionId } from '../../utils/mapProjection'
import { useI18n } from '../../i18n'
import { PaleotopographyLayer } from './PaleotopographyLayer'
import type { MapPoint, MapShape } from './mapScene'
import './ProjectedMap.css'
import { paintMapGeometry } from '../../utils/mapVectorRendering'
import { paintMapPoints, type ScreenPoint } from '../../utils/mapCanvasPoints'
import { useMapVectorWorker } from '../../hooks/useMapVectorWorker'

interface Props {
  timeInteracting?: boolean
  projectionId: MapProjectionId
  view: MapViewState
  onViewChange: (view: MapViewState) => void
  onProjectionChange: (projection: MapProjectionId) => void
  panelsVisible: boolean
  onTogglePanels: () => void
  shapes: MapShape[]
  fossils: MapPoint[]
  observations: MapPoint[]
  nodePoints?: MapPoint[]
  markerMode: FossilMarkerMode
  onSelect: (point: MapPoint) => void
  terrain?: { collection: RuntimePaleotopographyCollection; frame: RuntimePaleotopographyFrame }
  onTerrainStatus: (status: 'loading' | 'ready' | 'error', error?: string) => void
}

interface ShapeHit { path: Path2D; shape: MapShape; line: boolean; fill: boolean; width: number }

const NO_NODE_POINTS: MapPoint[] = []
const HOME_CAMERA = { longitude: 0, latitude: 0, zoom: 2 }
const INITIAL_SIZE = { width: 1, height: 1 }

function sameView(left: MapViewState, right: MapViewState) {
  return left.zoom === right.zoom && left.center[0] === right.center[0] && left.center[1] === right.center[1]
}

export function ProjectedMap({ timeInteracting = false, projectionId, view, onViewChange, onProjectionChange, panelsVisible, onTogglePanels, shapes, fossils, observations, nodePoints = NO_NODE_POINTS, markerMode, onSelect, terrain, onTerrainStatus }: Props) {
  const { t, number, language } = useI18n()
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
  const hitsRef = useRef<{ points: ScreenPoint[]; shapes: ShapeHit[] }>({ points: [], shapes: [] })
  const paintCount = useRef(0)
  const latestInputTime = useRef(0)
  const displayedShapes = useRef(shapes)
  const hoverSequence = useRef(0)
  const hasTerrain = Boolean(terrain)
  const vectorWorker = useMapVectorWorker(!hasTerrain && !fossils.length, (frame, snapshot) => {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) { frame.bitmap.close(); return }
    const started = performance.now()
    resizeViewportCanvas(canvas, { viewport: snapshot.size, pixelRatio: snapshot.ratio })
    context.resetTransform()
    context.clearRect(0, 0, canvas.width, canvas.height)
    context.drawImage(frame.bitmap, 0, 0); frame.bitmap.close()
    context.setTransform(snapshot.ratio, 0, 0, snapshot.ratio, 0, 0)
    const projection = createMapProjection(snapshot.projectionId, snapshot.camera, snapshot.size)
    const points = paintMapPoints(context, projection, NO_NODE_POINTS, snapshot.observations, snapshot.nodePoints, markerMode,
      count => t('{count} sampled occurrences', { count }))
    hitsRef.current = { points, shapes: [] }
    displayedShapes.current = snapshot.shapes
    const elapsed = performance.now() - started
    recordFrame(canvas, snapshot.camera, snapshot.projectionId, points.length, snapshot.nodePoints.length, elapsed,
      [0, 0, elapsed, 0], snapshot.inputTime)
    canvas.dataset.workerMs = frame.renderMs.toFixed(2)
    canvas.dataset.geometryMs = frame.geometryMs.toFixed(2)
    canvas.dataset.drawingMs = frame.drawingMs.toFixed(2)
    canvas.dataset.renderer = 'worker'
    canvas.dataset.renderQuality = snapshot.preview ? 'preview' : 'full'
  })

  function updateView(next: MapViewState) {
    cameraRef.current = normalizeMapView(next, projectionId)
    mapViewRef.current?.setCamera(fromLegacyView(cameraRef.current))
    onViewChange(cameraRef.current)
  }

  function recordFrame(canvas: HTMLCanvasElement, camera: MapViewState, projectionId: MapProjectionId,
    pointCount: number, nodeCount: number, elapsed: number, phases: number[], inputTime: number) {
    canvas.dataset.renderCount = String(++paintCount.current)
    canvas.dataset.projection = projectionId
    canvas.dataset.center = camera.center.join(',')
    canvas.dataset.zoom = String(camera.zoom)
    canvas.dataset.pointCount = String(pointCount)
    canvas.dataset.nodePointCount = String(nodeCount)
    canvas.dataset.renderMs = elapsed.toFixed(2)
    canvas.dataset.phases = phases.map(value => value.toFixed(2)).join(',')
    canvas.dataset.inputLatencyMs = inputTime ? (performance.now() - inputTime).toFixed(2) : '0'
  }

  const drawFrame = useEffectEvent((frame: MapViewFrame) => {
    const canvas = canvasRef.current
    const { projection, viewport: size, pixelRatio: ratio, interacting } = frame
    if (!canvas || size.width < 2 || size.height < 2) return
    const camera = toLegacyView(frame.camera)
    const last = displayRef.current
    if (!sameView(last.camera, camera) || last.interacting !== interacting || last.size.width !== size.width || last.size.height !== size.height) {
      displayRef.current = { camera, size, interacting }
      setDisplay(displayRef.current)
    }
    const preview = interacting || timeInteracting
    canvas.dataset.requestedCenter = camera.center.join(',')
    canvas.dataset.requestedZoom = String(camera.zoom)
    if (vectorWorker.active) {
      vectorWorker.render({ camera, projectionId, size, ratio, preview, shapes, observations, nodePoints, inputTime: latestInputTime.current })
      return
    }
    const context = canvas.getContext('2d')
    if (!context) return
    const started = performance.now()
    const geometry = paintMapGeometry(context, shapes, projection, size, ratio, preview ? Math.ceil(camera.zoom) : null, hasTerrain)
    const pointStart = performance.now()
    const points = paintMapPoints(context, projection, fossils, observations, nodePoints, markerMode,
      count => t('{count} sampled occurrences', { count }))
    hitsRef.current = { points, shapes: geometry.hits.map(hit => {
      const shape = shapes[hit.index]
      return { path: hit.path, shape, line: true, fill: Boolean(shape.fill), width: shape.width }
    }) }
    recordFrame(canvas, camera, projectionId, points.length, nodePoints.length, performance.now() - started,
      [geometry.gridMs, geometry.shapeMs, performance.now() - pointStart, 0], latestInputTime.current)
    canvas.dataset.geometryMs = geometry.geometryMs.toFixed(2)
    canvas.dataset.drawingMs = geometry.drawingMs.toFixed(2)
    canvas.dataset.renderer = 'main'
    canvas.dataset.renderQuality = preview ? 'preview' : 'full'
  })

  function hitAt(x: number, y: number): { point?: MapPoint; label: string } | null {
    const point = pickScreenPoint(hitsRef.current.points, [x, y])
    if (point) return { point, label: point.label }
    const context = canvasRef.current?.getContext('2d')
    if (!context) return null
    const hit = pickMapPath(context, hitsRef.current.shapes, [x, y], 6)
    return hit && hit.shape.label ? { label: hit.shape.label, point: hit.shape.point } : null
  }

  const mapState = useEffectEvent(() => ({
    camera: fromLegacyView(cameraRef.current),
    projection: projectionId,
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
    cameraRef.current = toLegacyView(next)
    onViewChange(cameraRef.current)
  })
  const pick = useEffectEvent(([x, y]: [number, number]) => {
    const point = hitAt(x, y)?.point
    if (point) onSelect(point)
    else if (vectorWorker.active) {
      const scene = displayedShapes.current
      void vectorWorker.hit(x, y).then(index => {
        if (scene !== displayedShapes.current) return
        const point = index === null ? null : scene[index]?.point
        if (point) onSelect(point)
      })
    }
  })
  const hover = useEffectEvent((pixel: [number, number] | null) => {
    const sequence = ++hoverSequence.current
    if (!pixel) { setTooltip(null); return }
    const [x, y] = pixel
    const hit = hitAt(x, y)
    setTooltip(hit ? { x, y, label: hit.label } : null)
    if (!hit && vectorWorker.active) void vectorWorker.hit(x, y).then(index => {
      if (sequence !== hoverSequence.current) return
      const shape = index === null ? null : displayedShapes.current[index]
      setTooltip(shape?.label ? { x, y, label: shape.label } : null)
    })
  })
  useLayoutEffect(() => {
    const host = hostRef.current
    const input = canvasRef.current
    if (!host || !input) return
    const sequence = hoverSequence
    const controller = mountMapView(host, {
      input,
      getState: () => mapState(),
      render: (frame) => drawFrame(frame),
      onCameraChange(next, inputTime) {
        cameraRef.current = toLegacyView(next)
        latestInputTime.current = inputTime ?? 0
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
      sequence.current++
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
    mapViewRef.current?.invalidate()
  }, [projectionId, shapes, timeInteracting, fossils, observations, nodePoints, markerMode, hasTerrain, t, vectorWorker.active, quality])

  return <div className="projected-map">
    <div className="projected-map__viewport" ref={hostRef}>
    {terrain && <PaleotopographyLayer
      collection={terrain.collection} frame={terrain.frame} projectionId={projectionId}
      camera={camera} viewport={size} interacting={interacting || timeInteracting} quality={quality} onStatus={onTerrainStatus}
    />}
    <canvas
      ref={canvasRef} className="projected-map__vectors" tabIndex={0} role="application"
      aria-label={t('Interactive map: drag to change the view centre; arrow keys pan, plus/minus zoom, Home resets.')}
    />
    {tooltip && <MapPopup anchor={[tooltip.x, tooltip.y]} viewport={size}
      options={{ placement: 'top', gap: 12 }} role="tooltip" className="projected-map__tooltip">
      {tooltip.label}
    </MapPopup>}
    </div>
    <details className="map-controls-window">
    <summary>{t('Map projection')} · + / −</summary>
    <div className="projected-map__controls">
      <label>{t('Projection')}<select aria-label={t('Map projection')} value={projectionId} onChange={(event) => onProjectionChange(event.target.value as MapProjectionId)}>
        <option value="mercator">{t('Mercator')}</option><option value="equal-earth">{t('Equal Earth (equal-area)')}</option>
      </select></label>
      <label>{t('Rendering quality')}<select value={qualityPreset} onChange={(event) => setQualityPreset(event.target.value as QualityPreset)}>
        <option value="performance">{t('Performance')}</option>
        <option value="balanced">{t('Balanced')}</option>
        <option value="quality">{t('High quality')}</option>
      </select></label>
      <div className="projected-map__zoom">
        <button type="button" aria-label={t('Zoom in')} disabled={camera.zoom >= ATLAS_ZOOM_LIMITS.max} onClick={() => updateView({ ...cameraRef.current, zoom: cameraRef.current.zoom + .5 })}>+</button>
        <button type="button" aria-label={t('Zoom out')} disabled={camera.zoom <= ATLAS_ZOOM_LIMITS.min} onClick={() => updateView({ ...cameraRef.current, zoom: cameraRef.current.zoom - .5 })}>−</button>
        <button type="button" onClick={() => updateView(toLegacyView(HOME_CAMERA))}>{t('Reset view')}</button>
        <button type="button" aria-pressed={panelsVisible} onClick={onTogglePanels}>{t(panelsVisible ? 'Hide map panels' : 'Show map panels')}</button>
      </div>
      <output data-testid="map-view-centre">{t('View centre')}: {number(Number(camera.center[0].toFixed(2)))}°, {number(Number(camera.center[1].toFixed(2)))}°</output>
      <small>{language === 'zh' ? '单指拖动 · 双指或触摸板捏合缩放' : 'Drag to pan · pinch with two fingers or a trackpad to zoom'}</small>
    </div>
    </details>
  </div>
}
