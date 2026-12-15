import {
  createProjection, invertPoint, normalizeCamera, panCamera, visiblePointProjector, zoomCamera,
  type ProjectionId, type Viewport,
} from '@dajiaohuang/orbcraft'
import { fromLegacyView, toLegacyView } from '@dajiaohuang/orbcraft/adapters'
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

export function normalizeMapView(view: MapViewState, kind: MapProjectionId): MapViewState {
  return toLegacyView(normalizeCamera(fromLegacyView(view), kind, ATLAS_ZOOM_LIMITS))
}

export function createMapProjection(kind: MapProjectionId, view: MapViewState, viewport: MapViewport): GeoProjection {
  return createProjection(kind, fromLegacyView(normalizeMapView(view, kind)), viewport).precision(0.7)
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
