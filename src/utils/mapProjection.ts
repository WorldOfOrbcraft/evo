import {
  invertPoint, normalizeCamera, panCamera, visiblePointProjector, zoomCamera,
  type Camera, type ProjectionId, type Viewport,
} from '@dajiaohuang/orbcraft'
import { fromLegacyView, toLegacyView } from '@dajiaohuang/orbcraft/adapters'
import { mapCameras, rotatingCameras, type CameraModel } from '@dajiaohuang/orbcraft/view/interact'
import type { GeoProjection } from 'd3'
import type { MapViewState } from '../types'

/** The map's projections, default first: three equal-area maps (one azimuthal, for polar and hemispheric views of
 *  past continents), a conformal polar map (stereographic, e.g. Gondwana seen over the South Pole), a globe, a
 *  compromise map and Mercator. Mollweide, the azimuthal equal-area map and the stereographic map come from
 *  Orbcraft's catalogue, each from its own entry (the interrupted Mollweide, equal-area in lobes over the continents
 *  for the world's past oceans, since Orbcraft 0.25 fills regions that cross a lobe's seam at a pole correctly) (`/projections/<id>`), loaded only when that map is chosen. */
export const MAP_PROJECTIONS = ['equal-earth', 'mollweide', 'interrupted-mollweide', 'azimuthal-equal-area', 'stereographic', 'orthographic', 'natural-earth', 'mercator'] as const
export type MapProjectionId = Extract<ProjectionId, typeof MAP_PROJECTIONS[number]>
const EXTENDED_PROJECTIONS: Partial<Record<MapProjectionId, () => Promise<{ register(): void }>>> = {
  mollweide: () => import('@dajiaohuang/orbcraft/projections/mollweide'),
  'azimuthal-equal-area': () => import('@dajiaohuang/orbcraft/projections/azimuthal-equal-area'),
  stereographic: () => import('@dajiaohuang/orbcraft/projections/stereographic'),
  'interrupted-mollweide': () => import('@dajiaohuang/orbcraft/projections/interrupted-mollweide'),
}

export function isMapProjectionId(value: unknown): value is MapProjectionId {
  return (MAP_PROJECTIONS as readonly unknown[]).includes(value)
}

const loading = new Map<MapProjectionId, Promise<void>>()
const registered = new Set<MapProjectionId>()
/** Whether the projection can be created in this realm now, without waiting. */
export function mapProjectionLoaded(id: MapProjectionId): boolean {
  return registered.has(id) || !EXTENDED_PROJECTIONS[id]
}
/** Resolves once the projection can be created in this realm (page or worker); core projections at once. */
export function loadMapProjection(id: MapProjectionId): Promise<void> {
  if (mapProjectionLoaded(id)) return Promise.resolve()
  let pending = loading.get(id)
  if (!pending) {
    pending = EXTENDED_PROJECTIONS[id]!().then(({ register }) => {
      register()
      registered.add(id)
    })
    pending.catch(() => loading.delete(id))
    loading.set(id, pending)
  }
  return pending
}
export type MapViewport = Viewport
export { MERCATOR_LATITUDE_LIMIT, visiblePointProjector, wrapLongitude } from '@dajiaohuang/orbcraft'

export const ATLAS_ZOOM_LIMITS = { min: 1, max: 6 }

/** The map's view as an Orbcraft camera and back, with its bearing: Orbcraft's legacy adapters carry none. `toMapView`
 *  always names `bearing` (undefined when north up), so merging it into the store's view clears an old turn. */
export function toMapCamera(view: MapViewState): Camera {
  const camera = fromLegacyView(view)
  return view.bearing ? { ...camera, bearing: view.bearing } : camera
}
export function toMapView(camera: Camera): MapViewState {
  return { ...toLegacyView(camera), bearing: camera.bearing || undefined }
}

export function normalizeMapView(view: MapViewState, kind: MapProjectionId): MapViewState {
  return { ...toLegacyView(normalizeCamera(fromLegacyView(view), kind, ATLAS_ZOOM_LIMITS)), bearing: view.bearing || undefined }
}

// The camera models the map draws with: Orbcraft's with the map's resampling precision, turned by the view's bearing
// (rotatingCameras: angle about the middle of the viewport, the viewport as the clip rectangle). One per projection;
// the map view (mountMapView's state `cameras`), the vector worker and the PaleoDEM raster all project through them.
const cameraModels = new Map<MapProjectionId, CameraModel>()
export function mapCameraModel(kind: MapProjectionId): CameraModel {
  let model = cameraModels.get(kind)
  if (!model) {
    const base = mapCameras(kind)
    cameraModels.set(kind, model = rotatingCameras({ ...base, project: (camera, viewport) => base.project(camera, viewport).precision(0.7) }))
  }
  return model
}

export function createMapProjection(kind: MapProjectionId, view: MapViewState, viewport: MapViewport): GeoProjection {
  return mapCameraModel(kind).project(toMapCamera(normalizeMapView(view, kind)), viewport) as GeoProjection
}

export function projectVisiblePoint(projection: GeoProjection, point: [number, number]): [number, number] | null {
  return visiblePointProjector(projection)(point)
}

export const invertMapPoint = invertPoint

export function panMapView(view: MapViewState, kind: MapProjectionId, viewport: MapViewport, dx: number, dy: number): MapViewState {
  return toLegacyView(panCamera(fromLegacyView(view), kind, viewport, dx, dy, ATLAS_ZOOM_LIMITS))
}

export function zoomMapView(view: MapViewState, kind: MapProjectionId, viewport: MapViewport, zoom: number, anchor: [number, number]): MapViewState {
  return toLegacyView(zoomCamera(fromLegacyView(view), kind, viewport, zoom, anchor, ATLAS_ZOOM_LIMITS))
}
