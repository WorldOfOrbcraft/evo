import type { GeoProjection } from 'd3'
import { drawMapPoints, projectMapPoints } from '@dajiaohuang/orbcraft/overlays'
import type { MapPoint } from '../components/map/mapScene'
export interface ScreenPoint extends MapPoint { x: number; y: number }

export function paintMapPoints(context: CanvasRenderingContext2D, projection: GeoProjection,
  observations: MapPoint[], nodePoints: MapPoint[]): ScreenPoint[] {
  const points = [...projectMapPoints(projection, observations), ...projectMapPoints(projection, nodePoints)]
  drawMapPoints(context, points, {
    text: point => point.nodeMap && point.nodeMap.count > 1 ? String(point.nodeMap.count) : undefined,
    strokeWidth: point => point.radius === 7 ? 2 : .7,
    textColor: '#172628',
    font: 'bold 11px system-ui',
    strokeOpacity: .9,
  })
  return points
}
