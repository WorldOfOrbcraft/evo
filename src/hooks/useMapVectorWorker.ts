import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { LatestFrameScheduler } from '@dajiaohuang/orbcraft/render/worker'
import type { MapShape, MapPoint } from '../components/map/mapScene'
import type { MapViewState } from '../types'
import type { MapProjectionId, MapViewport } from '../utils/mapProjection'
import type { VectorRequest, WorkerShape } from '../workers/mapVectors.worker'

export interface VectorSnapshot {
  camera: MapViewState; projectionId: MapProjectionId; size: MapViewport; ratio: number; preview: boolean;
  shapes: MapShape[]; observations: MapPoint[]; nodePoints: MapPoint[]; inputTime: number;
}
export interface VectorFrame {
  type: 'frame'; id: number; bitmap: ImageBitmap; renderMs: number; gridMs: number; shapeMs: number; geometryMs: number; drawingMs: number;
}
type VectorReply = VectorFrame | { type: 'error'; id: number; message: string }
type VectorHit = { type: 'hit'; id: number; index: number | null }
type PendingHit = {
  frame: { id: number; shapes: MapShape[] }; x: number; y: number
  hover: boolean; resolve: (shape: MapShape | null) => void
}
interface Engine {
  render: (snapshot: VectorSnapshot) => void
  hit: (x: number, y: number, hover: boolean) => Promise<MapShape | null>
}

function encodeShapes(shapes: MapShape[], previous: Map<MapShape['geometry'], number>): WorkerShape[] {
  return shapes.map(({ point: _point, geometry, ...style }) => ({
    ...style, geometry: previous.get(geometry) ?? geometry,
  }))
}

/** One in-flight render and one replaceable latest request, never a camera backlog. */
export function useMapVectorWorker(enabled: boolean, onFrame: (frame: VectorFrame, snapshot: VectorSnapshot) => boolean) {
  const [failed, setFailed] = useState(false)
  const supported = typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined'
  const active = enabled && supported && !failed
  const engine = useRef<Engine | null>(null)
  const latest = useRef<VectorSnapshot | null>(null)
  const present = useEffectEvent(onFrame)
  useEffect(() => {
    if (!active) return
    let disposed = false
    let worker: Worker
    try { worker = new Worker(new URL('../workers/mapVectors.worker.ts', import.meta.url), { type: 'module' }) }
    catch { queueMicrotask(() => setFailed(true)); return }
    let scene: MapShape[] | undefined
    let geometrySlots = new Map<MapShape['geometry'], number>()
    let displayed: { id: number; shapes: MapShape[] } | undefined
    let hitId = 0
    const pendingHits = new Map<number, PendingHit>()
    let activeHover: number | undefined
    let queuedHover: PendingHit | undefined
    function sendHit(request: PendingHit) {
      const id = ++hitId
      const { frame, x, y } = request
      pendingHits.set(id, request)
      worker.postMessage({ type: 'hit', id, frameId: frame.id, x, y } satisfies VectorRequest)
      return id
    }
    const frames = new LatestFrameScheduler<VectorSnapshot, VectorReply>({
      send(id, request) {
        // Reuse geometry objects from the previous worker scene in their new draw order.
        const changed = scene !== request.shapes
        const nextShapes = changed ? encodeShapes(request.shapes, geometrySlots) : undefined
        worker.postMessage({ type: 'render', id, camera: request.camera, size: request.size,
          projectionId: request.projectionId, ratio: request.ratio, preview: request.preview,
          shapes: nextShapes } satisfies VectorRequest)
        if (changed) {
          scene = request.shapes
          geometrySlots = new Map(scene.map(({ geometry }, index) => [geometry, index]))
        }
      },
      canPresent(snapshot, target) {
        return snapshot.preview && target.preview && snapshot.shapes === target.shapes
          && snapshot.observations === target.observations && snapshot.nodePoints === target.nodePoints
          && snapshot.projectionId === target.projectionId && snapshot.size.width === target.size.width
          && snapshot.size.height === target.size.height && snapshot.ratio === target.ratio
      },
      present(message, snapshot) {
        if (message.type === 'error') { fail(); return }
        if (present(message, snapshot)) {
          displayed = { id: message.id, shapes: snapshot.shapes }
          worker.postMessage({ type: 'display', frameId: message.id } satisfies VectorRequest)
        }
      },
      discard(message) { if (message.type === 'frame') message.bitmap.close() },
    })
    const state: Engine = {
      render(snapshot) {
        try { frames.request(snapshot) }
        catch { fail() }
      },
      hit(x, y, hover) {
        if (!displayed) return Promise.resolve(null)
        const frame = displayed
        return new Promise(resolve => {
          const request = { frame, x, y, hover, resolve }
          if (!hover) sendHit(request)
          else if (activeHover === undefined) activeHover = sendHit(request)
          else { queuedHover?.resolve(null); queuedHover = request }
        })
      },
    }
    engine.current = state
    function dispose() {
      disposed = true
      frames.dispose()
      worker.terminate()
      engine.current = null
      for (const request of pendingHits.values()) request.resolve(null)
      pendingHits.clear()
      queuedHover?.resolve(null)
      queuedHover = undefined
    }
    function fail() { if (!disposed) { dispose(); setFailed(true) } }
    worker.onerror = fail
    worker.onmessage = (event: MessageEvent<VectorReply | VectorHit>) => {
      const message = event.data
      if (message.type === 'hit') {
        const request = pendingHits.get(message.id)
        pendingHits.delete(message.id)
        if (request) request.resolve(message.index !== null && (!request.hover || displayed === request.frame)
          ? request.frame.shapes[message.index]
          : null)
        if (message.id === activeHover) {
          activeHover = undefined
          if (queuedHover) {
            if (queuedHover.frame === displayed) activeHover = sendHit(queuedHover)
            else queuedHover.resolve(null)
            queuedHover = undefined
          }
        }
        return
      }
      try { frames.complete(message.id, message) }
      catch { fail() }
    }
    if (latest.current) state.render(latest.current)
    return dispose
  }, [active])
  return {
    active,
    render(snapshot: VectorSnapshot) {
      latest.current = snapshot
      engine.current?.render(snapshot)
    },
    hit(x: number, y: number, hover = false): Promise<MapShape | null> {
      return engine.current?.hit(x, y, hover) ?? Promise.resolve(null)
    },
  }
}
