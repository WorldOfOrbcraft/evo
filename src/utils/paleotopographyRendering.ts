import { RasterProjectionCache, renderElevationPalette, type ElevationGridView } from "@dajiaohuang/orbcraft/terrain"
import { createMapProjection, type MapProjectionId, type MapViewport } from "./mapProjection"
import type { MapViewState } from "../types"

export interface ProjectedGridRequest {
  type: "render"
  id: number
  projectionId: MapProjectionId
  camera: MapViewState
  viewport: MapViewport
  width: number
  height: number
}

const palette = [
  [-6000, [5, 20, 48]],
  [-4000, [13, 47, 83]],
  [-2000, [24, 82, 120]],
  [-200, [58, 132, 158]],
  [0, [112, 176, 174]],
  [1, [72, 116, 70]],
  [300, [103, 138, 77]],
  [1000, [157, 143, 91]],
  [2000, [143, 104, 72]],
  [3600, [232, 226, 209]],
] as const
const projectionCache = new RasterProjectionCache()

export function renderProjectedGrid(grid: ElevationGridView, request: ProjectedGridRequest): Uint8ClampedArray {
  const { width, height, viewport, camera, projectionId } = request
  const projection = createMapProjection(projectionId, camera, viewport)
  const key = JSON.stringify([camera.center[0],camera.center[1],camera.zoom])
  return renderElevationPalette(grid, { projection, projectionId, viewport, width, height }, palette, projectionCache, key)
}
