import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { qualityPresets, type QualitySettings } from '@dajiaohuang/orbcraft'
import { LatestFrameScheduler } from '@dajiaohuang/orbcraft/render/worker'
import type { ElevationGridView } from '@dajiaohuang/orbcraft/terrain'
import { runtimeDataUrl } from '../../data-client/staticDataClient'
import type { RuntimePaleotopographyCollection, RuntimePaleotopographyFrame } from '../../data-client/types'
import type { MapViewState } from '../../types'
import type { MapProjectionId, MapViewport } from '../../utils/mapProjection'
import { renderProjectedGrid, type ProjectedGridRequest } from '../../utils/paleotopographyRendering'
import type { PaleotopographyInitializeMessage, PaleotopographyRenderMessage, PaleotopographyReply } from '../../workers/paleotopography.worker'

interface Props {
  collection: RuntimePaleotopographyCollection
  frame: RuntimePaleotopographyFrame
  projectionId: MapProjectionId
  camera: MapViewState
  viewport: MapViewport
  interacting: boolean
  quality?: Readonly<QualitySettings>
  onStatus?: (status: 'loading' | 'ready' | 'error', error?: string) => void
}

type RenderReply = Extract<PaleotopographyReply, { type: 'frame' | 'stale' | 'render-error' }>

interface Engine {
  worker: Worker
  /** The slice the layer currently shows or is loading. */
  slice: string | null
  frame: RuntimePaleotopographyFrame | null
  ready: boolean
  /** One full render in flight; only the newest waiting camera is kept. */
  renders: LatestFrameScheduler<ProjectedGridRequest, RenderReply>
}

function paintRaster(canvas: HTMLCanvasElement, width: number, height: number, rgba: Uint8ClampedArray): boolean {
  const context = canvas.getContext('2d')
  if (!context) return false
  // Assigning a canvas dimension reallocates and clears its backing store even
  // when the value is unchanged, so only do it when the raster size changes.
  if (canvas.width !== width) canvas.width = width
  if (canvas.height !== height) canvas.height = height
  // The ImageData wraps the freshly rendered pixels without copying them.
  context.putImageData(new ImageData(rgba as Uint8ClampedArray<ArrayBuffer>, width, height), 0, 0)
  canvas.hidden = false
  return true
}

/** Preview the verified grid with the current camera; refine in its worker at rest. */
export function PaleotopographyLayer({ collection, frame, projectionId, camera, viewport, interacting, quality = qualityPresets.balanced, onStatus }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const engineRef = useRef<Engine | null>(null)
  const sequence = useRef(0)
  const [loadedGrid, setLoadedGrid] = useState<{ frame: RuntimePaleotopographyFrame; grid: ElevationGridView } | null>(null)
  const report = useEffectEvent((status: 'loading' | 'ready' | 'error', error?: string) => onStatus?.(status, error))

  // One worker serves every time slice the layer shows. It keeps the verified
  // grids of recent slices, so returning to one does not download it again.
  useEffect(() => {
    let disposed = false
    const worker = new Worker(new URL('../../workers/paleotopography.worker.ts', import.meta.url), { type: 'module' })
    const renders = new LatestFrameScheduler<ProjectedGridRequest, RenderReply>({
      send: (id, request) => worker.postMessage({ ...request, id, slice: engine.slice! } satisfies PaleotopographyRenderMessage),
      // A completed old camera must never cover the current vectors.
      present: (message) => {
        const canvas = canvasRef.current
        if (message.type !== 'frame' || message.slice !== engine.slice || !canvas) return
        if (!paintRaster(canvas, message.width, message.height, new Uint8ClampedArray(message.rgba))) {
          report('error', 'Canvas 2D context is unavailable')
        }
      },
    })
    const engine: Engine = { worker, slice: null, frame: null, ready: false, renders }
    engineRef.current = engine
    worker.onmessage = (event: MessageEvent<PaleotopographyReply>) => {
      if (disposed) return
      const message = event.data
      // Replies for a slice the layer has since left are ignored.
      const current = message.slice === engine.slice
      if (message.type === 'ready') {
        if (!current || !engine.frame) return
        engine.ready = true
        setLoadedGrid({ frame: engine.frame, grid: message.grid })
        report('ready')
        return
      }
      if (message.type === 'error') {
        if (!current) return
        engine.ready = false
        renders.cancel()
        report('error', message.error)
        return
      }
      // Every other reply ends the render that was in flight.
      if (message.type === 'render-error' && current) {
        engine.ready = false
        renders.cancel()
        renders.complete(message.id, message)
        report('error', message.error)
        return
      }
      renders.complete(message.id, message)
    }
    worker.onerror = (event) => { if (!disposed) report('error', event.message || 'PaleoDEM worker failed') }
    return () => { disposed = true; renders.dispose(); worker.terminate(); if (engineRef.current === engine) engineRef.current = null }
  }, [])

  useEffect(() => {
    const engine = engineRef.current
    if (!engine) return
    const { grid } = frame
    const url = new URL(runtimeDataUrl(grid.url), document.baseURI).href
    engine.slice = `${url}#${grid.sha256}`
    engine.frame = frame
    engine.ready = false
    engine.renders.cancel()
    report('loading')
    engine.worker.postMessage({
      type: 'initialize', slice: engine.slice, url,
      sha256: grid.sha256, decodedSha256: grid.sourceSha256,
      decodedBytes: grid.sourceBytes, width: grid.width, height: grid.height,
    } satisfies PaleotopographyInitializeMessage)
  }, [collection, frame])

  useLayoutEffect(() => {
    engineRef.current?.renders.cancel()
    const canvas = canvasRef.current
    if (!canvas) return
    if (loadedGrid?.frame !== frame || viewport.width < 2 || viewport.height < 2) {
      canvas.hidden = true
      return
    }
    const previewScale = quality.previewPixels / qualityPresets.balanced.previewPixels
    const ratio = Math.min(1, 192 * previewScale / viewport.width, 128 * previewScale / viewport.height)
    const request: ProjectedGridRequest = {
      type: 'render', id: ++sequence.current, projectionId, camera, viewport,
      width: Math.max(1, Math.round(viewport.width * ratio)), height: Math.max(1, Math.round(viewport.height * ratio)),
    }
    // Paint before the browser presents the updated vectors. Do not hide the
    // terrain or wait for an asynchronous frame that continuous input can stale.
    if (!paintRaster(canvas, request.width, request.height, renderProjectedGrid(loadedGrid.grid, request))) {
      report('error', 'Canvas 2D context is unavailable')
    }
  }, [camera, viewport, projectionId, frame, loadedGrid, quality])

  useEffect(() => {
    const engine = engineRef.current
    if (!engine) return
    if (interacting || loadedGrid?.frame !== frame || viewport.width < 2 || viewport.height < 2) {
      engine.renders.cancel()
      return
    }
    // Refine only at rest; camera changes coalesce while a full frame is busy.
    const refineScale = quality.refinePixels / qualityPresets.balanced.refinePixels
    const ratio = Math.min(1, 1000 * refineScale / viewport.width, 800 * refineScale / viewport.height)
    if (!engine.ready || !engine.slice) return
    engine.renders.request({
      type: 'render', id: ++sequence.current, projectionId, camera, viewport,
      width: Math.max(1, Math.round(viewport.width * ratio)), height: Math.max(1, Math.round(viewport.height * ratio)),
    })
  }, [camera, viewport, projectionId, interacting, collection, frame, loadedGrid, quality])

  return <canvas ref={canvasRef} className="projected-map__terrain" aria-hidden="true" hidden />
}
