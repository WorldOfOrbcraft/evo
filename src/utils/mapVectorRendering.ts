import { paintMapGeometry as paintOrbcraftGeometry, type MapGeometryPathCache } from '@dajiaohuang/orbcraft/canvas'
import type { viewGeometry } from '@dajiaohuang/orbcraft/overlays'
import type { GeoProjection } from 'd3'
import type { MapShape } from '../components/map/mapScene'
import type { MapViewport } from './mapProjection'

export type VectorHit = ReturnType<typeof paintOrbcraftGeometry>['hits'][number]

// With `view` (viewGeometry), Orbcraft gives d3 only what each shape draws in this view, after
// the preview detail, with the same path; hits keep the indices of `shapes`. A phone view of the
// 65 Ma layers at zoom 4 or 6 gives d3 about 2,000–8,000 of their 105,943 points, the whole
// Equal Earth map at zoom 2 about 60,000. The worker passes viewGeometry in. The page paints
// the vectors itself only under terrain and does without it: imported there, its 7 KiB gzip
// would join the map route's chunks. A path cache is used either always with a view (the
// worker's) or never (the page's).
export function paintMapGeometry(context: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  shapes: MapShape[], projection: GeoProjection, size: MapViewport, ratio: number,
  previewZoom: number | null, transparentOcean = false, pathCache?: MapGeometryPathCache, view?: typeof viewGeometry) {
  return paintOrbcraftGeometry(context, shapes, projection, size, ratio, previewZoom, style(transparentOcean), pathCache, { view })
}

const style = (transparentOcean: boolean) => ({
  ocean: transparentOcean ? undefined : '#0b293b',
  outline: '#48636d',
  grid: '#35505a',
  gridOpacity: .45,
  gridWidth: .5,
})
