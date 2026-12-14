import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { memoWeak } from '@dajiaohuang/orbcraft/data/cache'
import { LatestFrameScheduler, WorkerRpc, WorkerSceneEncoder, type RpcEndpoint, type WorkerRpcReply } from '@dajiaohuang/orbcraft/render/worker'
import type { MapShape, MapPoint } from '../components/map/mapScene'
import type { MapViewState } from '../types'
import type { MapProjectionId, MapViewport } from '../utils/mapProjection'
import type { PackedSceneUpdate, VectorHitReply, VectorRequest, WorkerShape } from '../workers/mapVectors.worker'
import { packGeometry } from '../utils/packedGeometry'

/** New geometries of a scene update with their coordinates packed, and the buffers to transfer. */
function packScene(update: ReturnType<WorkerSceneEncoder<WorkerShape>['encode']>): { scene?: PackedSceneUpdate; transfer: Transferable[] } {
  if (!update) return { transfer: [] }
  const transfer: Transferable[] = []
  const shapes = update.shapes.map(shape => {
    if (!('value' in shape.geometry)) return shape
    const packed = packGeometry(shape.geometry.value)
    if (!packed) return shape
    transfer.push(packed.coordinates.buffer, packed.lengths.buffer)
    return { ...shape, geometry: { packed } }
  })
  return { scene: { ...update, shapes }, transfer }
}

export interface VectorSnapshot {
  camera: MapViewState; projectionId: MapProjectionId; size: MapViewport; ratio: number; preview: boolean;
  shapes: MapShape[]; observations: MapPoint[]; nodePoints: MapPoint[];
}
export interface VectorFrame {
  type: 'frame'; id: number; bitmap: ImageBitmap; renderMs: number; gridMs: number; shapeMs: number; geometryMs: number; drawingMs: number;
}
type VectorReply = VectorFrame | { type: 'error'; id: number; message: string }
type VectorHit = VectorHitReply
type HitCall = Omit<Extract<VectorRequest, { type: 'hit' }>, 'id'>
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
  // Limit inactive worker history by both distinct scenes and source vertices.
  return new WorkerSceneEncoder<WorkerShape>({
    maxWeight: 650_000,
    weight: memoWeak((geometry: NonNullable<MapShape['geometry']>) => geometryWeight(geometry)),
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
    let frames: LatestFrameScheduler<VectorSnapshot, VectorReply> | undefined
    // Hit requests are calls with their own ids; frame replies go to the frame scheduler.
    const hits = new WorkerRpc<HitCall, VectorHit>({
      create: () => new Worker(new URL('../workers/mapVectors.worker.ts', import.meta.url), { type: 'module' }),
      decode(data) {
        const message = data as VectorReply | WorkerRpcReply<VectorHit>
        if (!('type' in message)) return message
        try { frames?.complete(message.id, message) }
        catch { fail() }
        return undefined
      },
      workerError() {
        fail()
        return new Error('Map vector worker failed')
      },
    })
    let worker: Pick<RpcEndpoint, 'postMessage'>
    try {
      const created = hits.worker
      if (!created) throw new Error('Workers are unavailable')
      worker = created
    } catch { queueMicrotask(() => setFailed(true)); return }
    let scene: MapShape[] | undefined
    const scenes = createVectorSceneEncoder()
    let displayed: { id: number; shapes: MapShape[] } | undefined
    const hit = ({ frame, x, y }: PendingHit) => hits.call({ type: 'hit', frameId: frame.id, x, y })
    /** One hover hit in flight and one queued; a newer hover replaces the queued one. */
    const hovers = new LatestFrameScheduler<PendingHit, VectorHit>({
      send(id, request) {
        if (request.frame !== displayed) { request.resolve(null); hovers.fail(id); return }
        hit(request).then(reply => hovers.complete(id, reply), () => { request.resolve(null); hovers.fail(id) })
      },
      // The running hover always resolves with its own result, even while a newer one waits.
      canPresent: () => true,
      present(message, request) {
        request.resolve(message.index !== null && displayed === request.frame ? request.frame.shapes[message.index] : null)
      },
      replaced(request) { request.resolve(null) },
    })
    frames = new LatestFrameScheduler<VectorSnapshot, VectorReply>({
      send(id, request) {
        const changed = scene !== request.shapes
        const { scene: nextScene, transfer } = packScene(changed ? scenes.encode(request.shapes.map(({ point: _point, ...shape }) => shape)) : undefined)
        worker.postMessage({ type: 'render', id, camera: request.camera, size: request.size,
          projectionId: request.projectionId, ratio: request.ratio, preview: request.preview,
          scene: nextScene } satisfies VectorRequest, transfer)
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
        try { frames?.request(snapshot) }
        catch { fail() }
      },
      hit(x, y, hover) {
        if (!displayed) return Promise.resolve(null)
        const frame = displayed
        return new Promise(resolve => {
          const request = { frame, x, y, resolve }
          if (hover) hovers.request(request)
          else hit(request).then(reply => resolve(reply.index !== null ? frame.shapes[reply.index] : null), () => resolve(null))
        })
      },
    }
    engine.current = state
    function dispose() {
      disposed = true
      frames?.dispose()
      engine.current = null
      hovers.dispose()
      // Terminates the worker; every hit still waiting resolves with no shape.
      hits.fail(new DOMException('Map vector worker disposed', 'AbortError'))
    }
    function fail() { if (!disposed) { dispose(); setFailed(true) } }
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
