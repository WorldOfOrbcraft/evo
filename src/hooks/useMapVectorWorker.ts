import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { LatestFrameScheduler, WorkerSceneEncoder } from '@dajiaohuang/orbcraft/render/worker'
import type { MapShape, MapPoint } from '../components/map/mapScene'
import type { MapViewState } from '../types'
import type { MapProjectionId, MapViewport } from '../utils/mapProjection'
import type { VectorRequest, WorkerShape } from '../workers/mapVectors.worker'

export interface VectorSnapshot {
  camera: MapViewState; projectionId: MapProjectionId; size: MapViewport; ratio: number; preview: boolean;
  shapes: MapShape[]; observations: MapPoint[]; nodePoints: MapPoint[];
}
export interface VectorFrame {
  type: 'frame'; id: number; bitmap: ImageBitmap; renderMs: number; gridMs: number; shapeMs: number; geometryMs: number; drawingMs: number;
}
type VectorReply = VectorFrame | { type: 'error'; id: number; message: string }
type VectorHit = { type: 'hit'; id: number; index: number | null }
type PendingHit = {
  frame: { id: number; shapes: MapShape[] }; x: number; y: number
  resolve: (shape: MapShape | null) => void
}
interface Engine {
  render: (snapshot: VectorSnapshot) => void
  hit: (x: number, y: number, hover: boolean) => Promise<MapShape | null>
}

function coordinateCount(coordinates: unknown[]): number {
  if (typeof coordinates[0] === 'number') return 1
  let count = 0
  for (const children of coordinates) count += coordinateCount(children as unknown[])
  return count
}

function geometryWeight(object: MapShape['geometry'] | null): number {
  if (!object) return 0
  if ('features' in object) return 1 + object.features.reduce((count, feature) => count + geometryWeight(feature), 0)
  if ('geometry' in object) return 1 + geometryWeight(object.geometry)
  if ('geometries' in object) return 1 + object.geometries.reduce((count, geometry) => count + geometryWeight(geometry), 0)
  return 'coordinates' in object ? 1 + coordinateCount(object.coordinates) : 1
}

export function createVectorSceneEncoder() {
  const geometryWeights = new WeakMap<MapShape['geometry'], number>()
  // Limit inactive worker history by both distinct scenes and source vertices.
  return new WorkerSceneEncoder<WorkerShape>({
    maxWeight: 650_000,
    weight(geometry) {
      const cached = geometryWeights.get(geometry)
      if (cached !== undefined) return cached
      const count = geometryWeight(geometry)
      geometryWeights.set(geometry, count)
      return count
    },
  })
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
    const scenes = createVectorSceneEncoder()
    let displayed: { id: number; shapes: MapShape[] } | undefined
    // Hover hits use the scheduler's positive ids; direct hits count down from -1 so the ids never collide.
    let directHitId = 0
    const pendingHits = new Map<number, PendingHit>()
    function sendHit(id: number, request: PendingHit) {
      const { frame, x, y } = request
      pendingHits.set(id, request)
      worker.postMessage({ type: 'hit', id, frameId: frame.id, x, y } satisfies VectorRequest)
    }
    /** One hover hit in flight and one queued; a newer hover replaces the queued one. */
    const hovers = new LatestFrameScheduler<PendingHit, VectorHit>({
      send(id, request) {
        if (request.frame !== displayed) { request.resolve(null); hovers.fail(id) }
        else sendHit(id, request)
      },
      // The running hover always resolves with its own result, even while a newer one waits.
      canPresent: () => true,
      present(message, request, id) {
        pendingHits.delete(id)
        request.resolve(message.index !== null && displayed === request.frame ? request.frame.shapes[message.index] : null)
      },
      replaced(request) { request.resolve(null) },
    })
    const frames = new LatestFrameScheduler<VectorSnapshot, VectorReply>({
      send(id, request) {
        const changed = scene !== request.shapes
        const nextScene = changed ? scenes.encode(request.shapes.map(({ point: _point, ...shape }) => shape)) : undefined
        worker.postMessage({ type: 'render', id, camera: request.camera, size: request.size,
          projectionId: request.projectionId, ratio: request.ratio, preview: request.preview,
          scene: nextScene } satisfies VectorRequest)
        scene = request.shapes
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
          const request = { frame, x, y, resolve }
          if (hover) hovers.request(request)
          else sendHit(--directHitId, request)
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
      hovers.dispose()
    }
    function fail() { if (!disposed) { dispose(); setFailed(true) } }
    worker.onerror = fail
    worker.onmessage = (event: MessageEvent<VectorReply | VectorHit>) => {
      const message = event.data
      if (message.type === 'hit') {
        if (message.id > 0) { hovers.complete(message.id, message); return }
        const request = pendingHits.get(message.id)
        pendingHits.delete(message.id)
        if (request) request.resolve(message.index !== null ? request.frame.shapes[message.index] : null)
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
