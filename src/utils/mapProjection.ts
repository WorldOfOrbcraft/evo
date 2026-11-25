import {
  createProjection, invertPoint, normalizeCamera, panCamera, visiblePointProjector, zoomCamera,
  type ProjectionId, type Viewport,
} from '@dajiaohuang/orbcraft'
import { fromLegacyView, toLegacyView } from '@dajiaohuang/orbcraft/adapters'
import type { GeoProjection } from 'd3'
import type { MapViewState } from '../types'

export type MapProjectionId = Extract<ProjectionId, 'mercator' | 'equal-earth'>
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
