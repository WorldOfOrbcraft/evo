import { paintMapGeometry as paintOrbcraftGeometry, type MapGeometryPathCache } from '@dajiaohuang/orbcraft/canvas'
import type { GeoProjection } from 'd3'
import type { MapShape } from '../components/map/mapScene'
import type { MapViewport } from './mapProjection'

export type VectorHit = ReturnType<typeof paintOrbcraftGeometry>['hits'][number]

export function paintMapGeometry(context: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  shapes: MapShape[], projection: GeoProjection, size: MapViewport, ratio: number,
  previewZoom: number | null, transparentOcean = false, pathCache?: MapGeometryPathCache) {
  return paintOrbcraftGeometry(context, shapes, projection, size, ratio, previewZoom, {
    ocean: transparentOcean ? undefined : '#0b293b',
    outline: '#48636d',
    grid: '#35505a',
    gridOpacity: .45,
    gridWidth: .5,
  }, pathCache)
}
