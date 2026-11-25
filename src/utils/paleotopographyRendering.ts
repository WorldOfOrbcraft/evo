import { sampleElevation, type ElevationGridView } from "@dajiaohuang/orbcraft/terrain"
import { createMapProjection, invertMapPoint, type MapProjectionId, type MapViewport } from "./mapProjection"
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

function writeColor(elevation: number, rgba: Uint8ClampedArray, offset: number): void {
  let rgb: readonly number[] = palette[palette.length - 1][1]
  if (elevation <= palette[0][0]) rgb = palette[0][1]
  else {
    for (let index = 1; index < palette.length; index += 1) {
      const [upperValue, upperColor] = palette[index]
      const [lowerValue, lowerColor] = palette[index - 1]
      if (elevation > upperValue) continue
      const ratio = (elevation - lowerValue) / (upperValue - lowerValue)
      for (let channel = 0; channel < 3; channel += 1) {
        rgba[offset + channel] = Math.round(lowerColor[channel] + ratio * (upperColor[channel] - lowerColor[channel]))
      }
      rgba[offset + 3] = 255
      return
    }
  }
  rgba[offset] = rgb[0]; rgba[offset + 1] = rgb[1]; rgba[offset + 2] = rgb[2]; rgba[offset + 3] = 255
}

export function renderProjectedGrid(grid: ElevationGridView, request: ProjectedGridRequest): Uint8ClampedArray {
  const { width, height, viewport, camera, projectionId } = request
  const rgba = new Uint8ClampedArray(width * height * 4)
  const projection = createMapProjection(projectionId, camera, viewport)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const point = invertMapPoint(projection, projectionId, [(x + .5) * viewport.width / width, (y + .5) * viewport.height / height])
      if (!point) continue
      const elevation = sampleElevation(grid, point[0], point[1])
      if (elevation !== null) writeColor(elevation, rgba, (y * width + x) * 4)
    }
  }
  return rgba
}
