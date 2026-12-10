import {
  createProjection, invertPoint, normalizeCamera, panCamera, visiblePointProjector, zoomCamera,
  type ProjectionId, type Viewport,
} from '@dajiaohuang/orbcraft'
import { fromLegacyView, toLegacyView } from '@dajiaohuang/orbcraft/adapters'
import type { GeoProjection } from 'd3'
import type { MapViewState } from '../types'

/** The map's projections, default first: three equal-area maps (one azimuthal, for polar and hemispheric views of
 *  past continents), a globe, a compromise map and Mercator. Mollweide and the azimuthal equal-area map come from
 *  Orbcraft's catalogue (`/projections`), which loads only when one of them is chosen. */
export const MAP_PROJECTIONS = ['equal-earth', 'mollweide', 'azimuthal-equal-area', 'orthographic', 'natural-earth', 'mercator'] as const
export type MapProjectionId = Extract<ProjectionId, typeof MAP_PROJECTIONS[number]>
const EXTENDED_PROJECTIONS = ['mollweide', 'azimuthal-equal-area'] as const satisfies readonly MapProjectionId[]

export function isMapProjectionId(value: unknown): value is MapProjectionId {
  return (MAP_PROJECTIONS as readonly unknown[]).includes(value)
}

let extendedProjections: Promise<void> | undefined
let extendedRegistered = false
/** Whether the projection can be created in this realm now, without waiting. */
export function mapProjectionLoaded(id: MapProjectionId): boolean {
  return extendedRegistered || !(EXTENDED_PROJECTIONS as readonly MapProjectionId[]).includes(id)
}
/** Resolves once the projection can be created in this realm (page or worker); core projections at once. */
export function loadMapProjection(id: MapProjectionId): Promise<void> {
  if (mapProjectionLoaded(id)) return Promise.resolve()
  extendedProjections ??= import('@dajiaohuang/orbcraft/projections').then(({ registerExtendedProjections }) => {
    registerExtendedProjections(EXTENDED_PROJECTIONS)
    extendedRegistered = true
  })
  extendedProjections.catch(() => { extendedProjections = undefined })
  return extendedProjections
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
