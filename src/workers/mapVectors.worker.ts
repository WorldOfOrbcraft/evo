import { MapGeometryPathCache } from '@dajiaohuang/orbcraft/canvas'
import { pickMapPath } from '@dajiaohuang/orbcraft/overlays'
import { WorkerSceneDecoder, type WorkerSceneUpdate } from '@dajiaohuang/orbcraft/render/worker'
import { createMapProjection, type MapProjectionId, type MapViewport } from '../utils/mapProjection'
import { paintMapGeometry, type VectorHit } from '../utils/mapVectorRendering'
import type { MapViewState } from '../types'
import type { MapShape } from '../components/map/mapScene'

export type WorkerShape = Omit<MapShape, 'point'>
interface VectorViewport { camera: MapViewState; projectionId: MapProjectionId; size: MapViewport }
export type VectorRequest =
  | ({ type: 'render'; id: number; scene?: WorkerSceneUpdate<WorkerShape>; ratio: number; preview: boolean } & VectorViewport)
  | { type: 'display'; frameId: number }
  | { type: 'hit'; id: number; frameId: number; x: number; y: number }

interface PickFrame { id: number; hits: (VectorHit & { line: boolean; fill: boolean; width: number })[] }
let rendered: PickFrame | undefined
let displayed: PickFrame | undefined
const scenes = new WorkerSceneDecoder<WorkerShape>()
let viewport: VectorViewport | undefined
let projection: ReturnType<typeof createMapProjection>
const pathCache = new MapGeometryPathCache()
const canvas = new OffscreenCanvas(1, 1)
const context = canvas.getContext('2d')!
self.onmessage = (event: MessageEvent<VectorRequest>) => {
  const request = event.data
  if (request.type === 'display') {
    if (rendered?.id === request.frameId) displayed = rendered
    return
  }
  if (request.type === 'hit') {
    const index = request.frameId === displayed?.id
      ? pickMapPath(context, displayed.hits, [request.x, request.y], 6)?.index ?? null
      : null
    self.postMessage({ type: 'hit', id: request.id, index })
    return
  }
  try {
    const shapes = scenes.decode(request.scene)
    const started = performance.now()
    const { camera, projectionId, size } = request
    if (viewport?.projectionId !== projectionId || viewport.size.width !== size.width || viewport.size.height !== size.height
      || viewport.camera.zoom !== camera.zoom || viewport.camera.center[0] !== camera.center[0] || viewport.camera.center[1] !== camera.center[1]) {
      projection = createMapProjection(projectionId, camera, size)
      viewport = { camera, projectionId, size }
    }
    const result = paintMapGeometry(context, shapes, projection, request.size, request.ratio,
      request.preview ? Math.ceil(request.camera.zoom) : null, false, pathCache)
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
