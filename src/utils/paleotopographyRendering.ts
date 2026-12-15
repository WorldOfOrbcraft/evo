import {
  RasterProjectionCache, elevationPalette, packElevationPalette, registerElevationPalette, sampleElevation, writeShadedElevationColor, type ElevationGridView,
} from "@dajiaohuang/orbcraft/terrain"
import { createMapProjection, type MapProjectionId, type MapViewport } from "./mapProjection"
import type { MapViewState } from "../types"

export interface ProjectedGridRequest {
  type: "render"
  projectionId: MapProjectionId
  camera: MapViewState
  viewport: MapViewport
  width: number
  height: number
}

// PaleoDEM display colours by elevation (metres), registered once for the library's palette functions.
registerElevationPalette("evo-paleodem", [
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
])
const stops = packElevationPalette(elevationPalette("evo-paleodem"))

/** A PaleoDEM grid with its display relief: one byte per node, shade × SHADE_SCALE (land only). */
export interface ShadedElevationGrid extends ElevationGridView {
  shade?: Uint8Array
}
/** Relief bytes are shade × SHADE_SCALE; 0 (never written) reads as flat. */
export const SHADE_SCALE = 200
const projectionCache = new RasterProjectionCache()

export function renderProjectedGrid(grid: ShadedElevationGrid, request: ProjectedGridRequest): Uint8ClampedArray {
  const { width, height, viewport, camera, projectionId } = request
  const projection = createMapProjection(projectionId, camera, viewport)
  const key = `${camera.center[0]},${camera.center[1]},${camera.zoom}`
  const rgba = new Uint8ClampedArray(width * height * 4), { shade } = grid
  const [west, south, east, north] = grid.bounds, columns = grid.width - 1, rows = grid.height - 1
  projectionCache.visit(key, projection, projectionId, { viewport, width, height }, (offset, [lon, lat]) => {
    const elevation = sampleElevation(grid, lon, lat)
    if (elevation === null) return
    // The nearest node's relief (nodes span the bounds inclusively).
    const relief = shade ? shade[Math.round((north - lat) / (north - south) * rows) * grid.width + Math.round((lon - west) / (east - west) * columns)] / SHADE_SCALE : 1
    writeShadedElevationColor(stops, elevation, relief || 1, rgba, offset)
  })
  return rgba
}
