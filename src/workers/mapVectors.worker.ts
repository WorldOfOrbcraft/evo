import { MapGeometryPathCache } from '@dajiaohuang/orbcraft/canvas'
import { pickMapPath, viewGeometry } from '@dajiaohuang/orbcraft/overlays'
import { serveWorkerRpc, WorkerSceneDecoder, type WorkerSceneUpdate } from '@dajiaohuang/orbcraft/render/worker'
import { createMapProjection, loadMapProjection, mapProjectionLoaded, type MapProjectionId, type MapViewport } from '../utils/mapProjection'
import { paintMapGeometry, type VectorHit } from '../utils/mapVectorRendering'
import type { MapViewState } from '../types'
import type { MapShape } from '../components/map/mapScene'
import { unpackGeometry, type PackedValue } from '../utils/packedGeometry'

export type WorkerShape = Omit<MapShape, 'point'>
type SceneShape = WorkerSceneUpdate<WorkerShape>['shapes'][number]
/** A scene update whose new geometries may travel packed (../utils/packedGeometry). */
export type PackedSceneUpdate = Omit<WorkerSceneUpdate<WorkerShape>, 'shapes'> & {
  shapes: (SceneShape | (Omit<SceneShape, 'geometry'> & { geometry: { packed: PackedValue } }))[]
}
const unpackScene = (scene: PackedSceneUpdate | undefined): WorkerSceneUpdate<WorkerShape> | undefined => scene && {
  ...scene,
  shapes: scene.shapes.map(shape => 'packed' in shape.geometry
    ? { ...shape, geometry: { value: unpackGeometry(shape.geometry.packed) as WorkerShape['geometry'] } } : shape as SceneShape),
}
interface VectorViewport { camera: MapViewState; projectionId: MapProjectionId; size: MapViewport }
export type VectorRequest =
  | ({ type: 'render'; id: number; scene?: PackedSceneUpdate; ratio: number; preview: boolean } & VectorViewport)
  | { type: 'display'; frameId: number }
  /** A WorkerRpc call; answered `{id, data: VectorHitReply}`. */
  | { type: 'hit'; id: number; frameId: number; x: number; y: number }
  | { id: number; cancel: true }
export interface VectorHitReply { index: number | null }
type HitRequest = Extract<VectorRequest, { type: 'hit' }>

interface PickFrame { id: number; hits: (VectorHit & { line: boolean; fill: boolean; width: number })[] }
let rendered: PickFrame | undefined
let displayed: PickFrame | undefined
const scenes = new WorkerSceneDecoder<WorkerShape>()
let viewport: VectorViewport | undefined
let projection: ReturnType<typeof createMapProjection>
const pathCache = new MapGeometryPathCache()
const canvas = new OffscreenCanvas(1, 1)
const context = canvas.getContext('2d')!
// Hits are calls; render and display messages drive the page's frame scheduler.
serveWorkerRpc<HitRequest, VectorHitReply>((request) => ({
  index: request.frameId === displayed?.id ? pickMapPath(context, displayed.hits, [request.x, request.y], 6)?.index ?? null : null,
}), {
  decode(message) {
    const request = message as VectorRequest
    if ('cancel' in request) return { id: request.id, cancel: true }
    if (request.type === 'hit') return { id: request.id, request }
    if (request.type === 'display') { if (rendered?.id === request.frameId) displayed = rendered }
    // A projection of Orbcraft's catalogue is registered in this worker on its first frame.
    else if (mapProjectionLoaded(request.projectionId)) render(request)
    else loadMapProjection(request.projectionId).then(() => render(request),
      error => self.postMessage({ type: 'error', id: request.id, message: String(error) }))
    return undefined
  },
})

function render(request: Extract<VectorRequest, { type: 'render' }>) {
  try {
    const shapes = scenes.decode(unpackScene(request.scene))
    const started = performance.now()
    const { camera, projectionId, size } = request
    if (viewport?.projectionId !== projectionId || viewport.size.width !== size.width || viewport.size.height !== size.height
      || viewport.camera.zoom !== camera.zoom || viewport.camera.center[0] !== camera.center[0] || viewport.camera.center[1] !== camera.center[1]) {
      projection = createMapProjection(projectionId, camera, size)
      viewport = { camera, projectionId, size }
    }
    const result = paintMapGeometry(context, shapes, projection, request.size, request.ratio,
      request.preview ? Math.ceil(request.camera.zoom) : null, false, pathCache, viewGeometry)
    rendered = { id: request.id, hits: result.hits.map(hit => ({
      ...hit, line: true, fill: Boolean(shapes[hit.index].fill), width: shapes[hit.index].width,
    })) }
    const bitmap = canvas.transferToImageBitmap()
    self.postMessage({ type: 'frame', id: request.id, bitmap, renderMs: performance.now() - started,
      gridMs: result.gridMs, shapeMs: result.shapeMs, geometryMs: result.geometryMs, drawingMs: result.drawingMs,
      reusedPaths: result.reusedPaths, projectedPaths: result.projectedPaths }, { transfer: [bitmap] })
  } catch (error) {
    self.postMessage({ type: 'error', id: request.id, message: String(error) })
  }
}
