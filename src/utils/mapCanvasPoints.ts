import type { GeoProjection } from 'd3'
import { clusterMapPoints, drawMapPoints, projectMapPoints } from '@dajiaohuang/orbcraft/overlays'
import type { MapPoint } from '../components/map/mapScene'
import type { FossilMarkerMode } from '../store/mapSlice'
export interface ScreenPoint extends MapPoint { x: number; y: number }

export function paintMapPoints(context: CanvasRenderingContext2D, projection: GeoProjection,
  fossils: MapPoint[], observations: MapPoint[], nodePoints: MapPoint[], markerMode: FossilMarkerMode,
  label: (count: number) => string): ScreenPoint[] {
  const rawFossils = projectMapPoints(projection, fossils)
  const density = markerMode === 'density'
  const displayedFossils = markerMode === 'points' ? rawFossils : clusterMapPoints<ScreenPoint>(rawFossils, {
    cellSize: density ? 70 : 40,
    minPoints: 21,
    exclude: point => point.radius === 7,
    aggregate: points => ({
      position: points[0].position,
      x: points.reduce((sum, point) => sum + point.x, 0) / points.length,
      y: points.reduce((sum, point) => sum + point.y, 0) / points.length,
      radius: Math.min(density ? 28 : 20, 6 + Math.log2(points.length + 1) * 3),
      color: density ? '#f58a65' : '#ffd700',
      opacity: density ? .24 : .4,
      label: label(points.length),
    }),
  })
  const points = [...projectMapPoints(projection, observations), ...displayedFossils, ...projectMapPoints(projection, nodePoints)]
  drawMapPoints(context, points, {
    text: point => point.nodeMap && point.nodeMap.count > 1 ? String(point.nodeMap.count) : undefined,
    strokeWidth: point => point.radius === 7 ? 2 : .7,
    textColor: '#172628',
    font: 'bold 11px system-ui',
    strokeOpacity: .9,
  })
  return points
}
