import {
  normalizeCamera,
  type ProjectionId, type Viewport,
} from '@dajiaohuang/orbcraft'
import { fromLegacyView, updateLegacyView } from '@dajiaohuang/orbcraft/adapters'
import { mapCameras, rotatingCameras, type CameraModel } from '@dajiaohuang/orbcraft/view/interact'
import { azimuthalEqualAreaChoice, interruptedBoggsChoice, interruptedHomolosineChoice, interruptedMollweideChoice, loadProjectionChoice, mollweideChoice, projectionReady, stereographicChoice } from '@dajiaohuang/orbcraft/projections/catalog'
import type { GeoProjection } from 'd3'
import type { MapViewState } from '../types'

/** The map's projections, default first: three equal-area maps (one azimuthal, for polar and hemispheric views of
 *  past continents), a conformal polar map (stereographic, e.g. Gondwana seen over the South Pole), a globe, a
 *  compromise map and Mercator. Mollweide, the azimuthal equal-area map and the stereographic map come from
 *  Orbcraft's catalogue, each from its own entry (the interrupted Mollweide, equal-area in lobes over the continents
 *  for the world's past oceans, since Orbcraft 0.25 fills regions that cross a lobe's seam at a pole correctly) (`/projections/<id>`), loaded only when that map is chosen.
 *  Goode's interrupted homolosine and the interrupted Boggs eumorphic are the other two lobed equal-area maps: since
 *  Orbcraft 0.33 they invert a row of pixels at a time, and since 0.41 the PaleoDEM raster's fastInverse inverts them
 *  lobe by lobe with results identical to the exact path, so the lobed maps pan as fast as the others. */
export const MAP_PROJECTIONS = ['equal-earth', 'mollweide', 'interrupted-mollweide', 'interrupted-homolosine', 'interrupted-boggs', 'azimuthal-equal-area', 'stereographic', 'orthographic', 'natural-earth', 'mercator'] as const
export type MapProjectionId = Extract<ProjectionId, typeof MAP_PROJECTIONS[number]>
/** The catalogue's choices of the extended maps: the list names the loaders this page bundles, one chunk per map. */
const EXTENDED_PROJECTIONS = [mollweideChoice, azimuthalEqualAreaChoice, stereographicChoice, interruptedMollweideChoice, interruptedHomolosineChoice, interruptedBoggsChoice]

export function isMapProjectionId(value: unknown): value is MapProjectionId {
  return (MAP_PROJECTIONS as readonly unknown[]).includes(value)
}

/** Whether the projection can be created in this realm now, without waiting. */
export const mapProjectionLoaded = (id: MapProjectionId): boolean => projectionReady(id)
/** Resolves once the projection can be created in this realm (page or worker); core projections at once. The catalogue's choice loads its entry once and again after a failed load. */
export const loadMapProjection = (id: MapProjectionId): Promise<void> => loadProjectionChoice(EXTENDED_PROJECTIONS, id)
export type MapViewport = Viewport
export { MERCATOR_LATITUDE_LIMIT, visiblePointProjector, wrapLongitude } from '@dajiaohuang/orbcraft'

export const ATLAS_ZOOM_LIMITS = { min: 1, max: 6 }

/** The map's view within the zoom limits, its turn kept (Orbcraft 0.27's legacy adapters carry the bearing). The view
 *  always names `bearing` (undefined when north up), so merging it into the store's view clears an old turn. */
export function normalizeMapView(view: MapViewState, kind: MapProjectionId): MapViewState {
  return updateLegacyView(view, (camera) => normalizeCamera(camera, kind, ATLAS_ZOOM_LIMITS), { clearBearing: true })
}

// The camera models the map draws with: Orbcraft's with the map's resampling precision, turned by the view's bearing
// (rotatingCameras: angle about the middle of the viewport, the viewport as the clip rectangle). One per projection;
// the map view (mountMapView's state `cameras`), the vector worker and the PaleoDEM raster all project through them.
const cameraModels = new Map<MapProjectionId, CameraModel>()
export function mapCameraModel(kind: MapProjectionId): CameraModel {
  let model = cameraModels.get(kind)
  if (!model) cameraModels.set(kind, model = rotatingCameras(mapCameras(kind, { precision: 0.7 })))
  return model
}

export function createMapProjection(kind: MapProjectionId, view: MapViewState, viewport: MapViewport): GeoProjection {
  return mapCameraModel(kind).project(fromLegacyView(normalizeMapView(view, kind)), viewport) as GeoProjection
}
