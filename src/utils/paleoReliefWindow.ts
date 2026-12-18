// Geographic windows for the PaleoDEM relief export. The window arithmetic (typed ranges, the visible box of any
// projection, snapping to cell edges across the antimeridian, nearest selection under a cell budget) is Orbcraft's
// `terrain/cell-window`: a small pure module with no DOM, so the page, the worker and the tests share that one
// definition. What stays here is Evo's: the export scopes and the image width that suits `reliefSvg`'s margins.
export {
  cropCells, fitCells, globalBounds, normalizeRange, snapWindow, spanExtent, visibleGeographicWindow,
} from '@dajiaohuang/orbcraft/terrain/cell-window'
export type {
  CellRaster, CellSnap, CellSpan, CellWindow, GeographicWindow, VisibleProjector,
  CellWindowOptions as CropOptions, WindowBounds as ReliefBounds, WindowRangeCheck as ReliefRangeCheck, WindowRangeError as ReliefRangeError,
} from '@dajiaohuang/orbcraft/terrain/cell-window'
import type { WindowBounds } from '@dajiaohuang/orbcraft/terrain/cell-window'

export type ReliefScope = 'frame' | 'visible' | 'custom'

/**
 * An image width for `reliefSvg`: the preferred width unless the map would be taller than `maxMapHeight` (a thin tall
 * window) or flatter than 24 px (a thin wide one), within Orbcraft's 320 to 16384 pixel range. It mirrors the
 * writer's margin arithmetic and is only a suggestion: the writer still rejects an impossible shape.
 */
export function chooseSvgWidth(bounds: WindowBounds, preferred = 2400, maxMapHeight = 7000): number {
  const [west, south, east, north] = bounds
  const squeeze = Math.cos(Math.max(-85, Math.min(85, (south + north) / 2)) * Math.PI / 180)
  const ratio = (north - south) / ((east - west) * squeeze)
  const mapWidth = (imageWidth: number) => {
    const font = Math.min(28, Math.max(10, Math.round(imageWidth / 120)))
    return imageWidth - Math.round(font * 5.6) - Math.round(font * 1.6)
  }
  let imageWidth = Math.max(320, Math.min(16384, Math.round(preferred)))
  for (let attempt = 0; attempt < 8 && mapWidth(imageWidth) * ratio > maxMapHeight && imageWidth > 320; attempt++) {
    imageWidth = Math.max(320, Math.floor(imageWidth * maxMapHeight / (mapWidth(imageWidth) * ratio)))
  }
  for (let attempt = 0; attempt < 8 && mapWidth(imageWidth) * ratio < 24 && imageWidth < 16384; attempt++) {
    imageWidth = Math.min(16384, Math.ceil(imageWidth * 24 / (mapWidth(imageWidth) * ratio)) + 8)
  }
  return imageWidth
}
