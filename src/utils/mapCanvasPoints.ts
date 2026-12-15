import type { GeoProjection } from 'd3'
import { visiblePointProjector } from '@dajiaohuang/orbcraft'
import { drawMapPoints, pickScreenPoint, projectMapPoints } from '@dajiaohuang/orbcraft/overlays'
import { createPointCloud, fillCloudClasses } from '@dajiaohuang/orbcraft/overlays/cloud'
import type { MapPoint } from '../components/map/mapScene'
export interface ScreenPoint extends MapPoint { x: number; y: number }

/** What a painted frame can pick: a node point (with its count) first, then a CAO2024 observation. */
export interface PointHits { pick(pixel: [number, number]): MapPoint | null }
export const NO_POINT_HITS: PointHits = { pick: () => null }

// The CAO2024 observations go through Orbcraft's point cloud (./overlays/cloud): one screen buffer reused from frame to
// frame, the points off the view culled, and the dots filled class by class (fillCloudClasses: the fill style and alpha
// set once per colour and radius, in the order of the kinds), so a frame of thousands of reconstructed points stays
// cheap. Node points keep drawMapPoints: they carry a count and a stroke. Observations are filled at their opacity
// without drawMapPoints' 0.7 px rim of the same colour.
const cloud = createPointCloud<MapPoint>()
const classKey = (point: MapPoint) => `${point.color}|${point.radius}|${point.opacity}`
const PADDING = 6

export function paintMapPoints(context: CanvasRenderingContext2D, projection: GeoProjection, size: { width: number; height: number },
  observations: MapPoint[], nodePoints: MapPoint[]): PointHits {
  const project = visiblePointProjector(projection)
  cloud.update(observations, { width: size.width, height: size.height, padding: PADDING, project: point => project(point.position) })
  const alpha = context.globalAlpha
  const radii = new Map<string, number>(), alphas = new Map<string, number>()
  for (const point of observations) { const key = classKey(point); if (!radii.has(key)) { radii.set(key, point.radius); alphas.set(key, point.opacity) } }
  for (const key of radii.keys()) {
    // One class per call, so each class's alpha is set before its fills.
    context.globalAlpha = alphas.get(key)!
    fillCloudClasses(context, { items: cloud.items, screen: cloud.screen, visible: cloud.visible.filter(i => classKey(observations[i]) === key) }, radii.get(key)!,
      { by: () => key, style: () => key.split('|')[0], radius: () => radii.get(key)! })
  }
  context.globalAlpha = alpha
  const nodes: ScreenPoint[] = projectMapPoints(projection, nodePoints)
  drawMapPoints(context, nodes, {
    text: point => point.nodeMap && point.nodeMap.count > 1 ? String(point.nodeMap.count) : undefined,
    strokeWidth: point => point.radius === 7 ? 2 : .7,
    textColor: '#172628',
    font: 'bold 11px system-ui',
    strokeOpacity: .9,
  })
  return {
    pick(pixel) {
      const node = pickScreenPoint(nodes, pixel)
      if (node) return node
      return cloud.pick(pixel, 8)?.item ?? null
    },
  }
}
