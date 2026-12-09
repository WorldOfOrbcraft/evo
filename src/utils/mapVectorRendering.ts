import { mapDisplayDetail } from '@dajiaohuang/orbcraft'
import { paintMapGeometry as paintOrbcraftGeometry, type MapGeometryPathCache } from '@dajiaohuang/orbcraft/canvas'
import type { Viewable, viewGeometry } from '@dajiaohuang/orbcraft/overlays'
import type { GeoPermissibleObjects, GeoProjection } from 'd3'
import type { MapShape } from '../components/map/mapScene'
import type { MapViewport } from './mapProjection'

export type VectorHit = ReturnType<typeof paintOrbcraftGeometry>['hits'][number]

// What d3 needs of each shape for one projection (viewGeometry: the same path, command
// for command, without what the clip rectangle cuts away), kept with the projection so that
// a repaint at rest hands the path cache the same objects. A zoomed-in phone view of the
// 65 Ma layers gives d3 1,548–16,224 of their 105,943 points. The worker passes viewGeometry
// in. The page paints the vectors itself only under terrain and does without it: imported
// there, its 7 KiB gzip would join the map route's chunks.
const views = new WeakMap<GeoProjection, { needed: (geometry: Viewable) => Viewable | null, kept: WeakMap<object, GeoPermissibleObjects | null> }>()

export function paintMapGeometry(context: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  shapes: MapShape[], projection: GeoProjection, size: MapViewport, ratio: number,
  previewZoom: number | null, transparentOcean = false, pathCache?: MapGeometryPathCache, view?: typeof viewGeometry) {
  if (!view) return paintOrbcraftGeometry(context, shapes, projection, size, ratio, previewZoom, style(transparentOcean), pathCache)
  let viewed = views.get(projection)
  if (!viewed) views.set(projection, viewed = { needed: view(projection) as (geometry: Viewable) => Viewable | null, kept: new WeakMap() })
  const drawn: MapShape[] = [], indices: number[] = []
  for (let index = 0; index < shapes.length; index++) {
    const shape = shapes[index]
    // The detail Orbcraft's paintMapGeometry draws while the view moves, taken first:
    // mapDisplayDetail keeps it per source geometry, and viewGeometry per coordinate array.
    const source = previewZoom === null ? shape.geometry : mapDisplayDetail(shape.geometry, previewZoom + (shape.fill ? 1 : 0))
    let geometry = viewed.kept.get(source)
    if (geometry === undefined) viewed.kept.set(source, geometry = source.type === 'Sphere' ? source : viewed.needed(source as Viewable))
    if (!geometry) continue
    drawn.push(geometry === shape.geometry ? shape : { ...shape, geometry })
    indices.push(index)
  }
  const result = paintOrbcraftGeometry(context, drawn, projection, size, ratio, null, style(transparentOcean), pathCache)
  return { ...result, hits: result.hits.map(hit => ({ ...hit, index: indices[hit.index] })) }
}

const style = (transparentOcean: boolean) => ({
  ocean: transparentOcean ? undefined : '#0b293b',
  outline: '#48636d',
  grid: '#35505a',
  gridOpacity: .45,
  gridWidth: .5,
})
