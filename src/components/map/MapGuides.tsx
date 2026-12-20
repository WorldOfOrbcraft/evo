// Map guides, loaded only when a reader turns one on: a scale bar with graticule labels, and a
// distance measurement between positions on the reconstructed map. Both are drawn over the map
// imperatively on every map frame (ProjectedMap calls `draw`), so they follow a drag without a
// React render per frame.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { geoPath } from 'd3'
import { invertPoint, visiblePointProjector, type LonLat } from '@dajiaohuang/orbcraft'
import { graticule, scaleBar } from '@dajiaohuang/orbcraft/guides'
import { createMapLabels } from '@dajiaohuang/orbcraft/labels'
import { Ellipsoid, WGS84, geodesicLine, geodesicPath } from '@dajiaohuang/orbcraft/geodesy'
import type { MapViewFrame } from '@dajiaohuang/orbcraft/view'
import type { MapProjectionId } from '../../utils/mapProjection'
import type { CoordinateMode } from '../../utils/spatial'
import { ScaleBar } from '@dajiaohuang/orbcraft/react/map-ui'
import { useI18n } from '../../i18n'
import './MapGuides.css'

/** Distances are geodesics on the WGS84 ellipsoid; the scale bar takes the map to be of a sphere of
 *  WGS84's mean radius R1 = a(1 − f/3) = 6,371,008.8 m (Orbcraft's scaleBar maps a sphere). */
const ELLIPSOID = new Ellipsoid(WGS84.a, WGS84.f)
export const EARTH_MEAN_RADIUS_M = WGS84.a * (1 - WGS84.f / 3)
const LINES_30 = graticule({ step: [30, 30] })
const LINES_10 = graticule({ step: [10, 10] })
const MAX_POINTS = 20

export interface MapGuidesHandle {
  draw: (frame: MapViewFrame) => void
  /** Adds a measured position at a pixel of the map; false where the map shows no position. */
  pick: (pixel: [number, number]) => boolean
}

interface Props {
  scale: boolean
  measure: boolean
  projectionId: MapProjectionId
  /** The CAO2024 frame shown, and the requested age, for the measurement's source line. */
  frameAgeMa: number | null
  requestedAgeMa: number
  coordinateMode: CoordinateMode
  connect: (handle: MapGuidesHandle | null) => void
  /** The latest frame, to draw at once when the guides mount or change. */
  lastFrame: () => MapViewFrame | null
}

/** Total and per-leg geodesic lengths in metres, with each leg's initial bearing (degrees clockwise from the
 *  reconstruction's north, in (-180, 180]): Orbcraft's geodesicPath, the shortest geodesic of each leg. */
export function measuredLegs(points: readonly LonLat[]): { legs: number[]; bearings: number[]; total: number } {
  const path = geodesicPath(ELLIPSOID, points)
  return { legs: path.legs.map(leg => leg.distance), bearings: path.legs.map(leg => leg.initialBearing), total: path.total }
}

const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const
const COMPASS_ZH: Record<typeof COMPASS[number], string> = { N: '北', NE: '东北', E: '东', SE: '东南', S: '南', SW: '西南', W: '西', NW: '西北' }
/** A bearing as degrees in [0, 360) and the nearest of eight compass points. */
export function formatBearing(bearing: number, zh: boolean): string {
  const degrees = ((Math.round(bearing) % 360) + 360) % 360
  const point = COMPASS[Math.round(degrees / 45) % 8]
  return `${degrees}° ${zh ? COMPASS_ZH[point] : point}`
}

export function formatDistance(metres: number, number: (value: number) => string): string {
  if (metres < 1000) return `${number(Math.round(metres))} m`
  const km = metres / 1000
  return `${number(Number(km.toFixed(km < 10 ? 2 : km < 100 ? 1 : 0)))} km`
}

export default function MapGuides({ scale, measure, projectionId, frameAgeMa, requestedAgeMa, coordinateMode, connect, lastFrame }: Props) {
  const { t, number, language } = useI18n()
  const [points, setPoints] = useState<LonLat[]>([])
  const pointsRef = useRef(points)
  pointsRef.current = points
  const frameRef = useRef<MapViewFrame | null>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const lineRef = useRef<SVGPathElement>(null)
  const markersRef = useRef<SVGGElement>(null)
  const labelsRef = useRef<SVGGElement>(null)
  const [bar, setBar] = useState<{ metres: number; pixels: number; isotropic: boolean } | null>(null)
  const kind = projectionId

  function draw(frame: MapViewFrame) {
    frameRef.current = frame
    const svg = svgRef.current
    if (!svg) return
    const { width, height } = frame.viewport
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`)
    const visible = visiblePointProjector(frame.projection)
    const inside = (pixel: [number, number] | null): pixel is [number, number] => Boolean(pixel)
      && pixel![0] >= 0 && pixel![0] <= width && pixel![1] >= 0 && pixel![1] <= height
    const at = (x: number, y: number) => invertPoint(frame.projection, kind, [x, y], visible)

    // Scale bar at the view centre, with graticule labels where the map meets the bottom and the
    // left of the view: meridians along the parallel there (within ±60°, so that they do not crowd
    // towards a pole), parallels along the meridian there.
    const labels = labelsRef.current!
    labels.replaceChildren()
    if (scale) {
      const centre = at(width / 2, height / 2)
      const bar = centre && scaleBar(frame.projection, centre, EARTH_MEAN_RADIUS_M, { maxPixels: Math.min(140, width / 3) })
      // Orbcraft's ScaleBar draws it; the state changes only when the bar does (a tenth of a pixel, the distance, the direction).
      const next = bar ? { metres: bar.metres, pixels: Math.round(bar.pixels * 10) / 10, isotropic: bar.isotropic } : null
      setBar(current => current?.metres === next?.metres && current?.pixels === next?.pixels && current?.isotropic === next?.isotropic ? current : next)
      const lines = frame.camera.zoom < 3 ? LINES_30 : LINES_10
      const firstOnMap = (x: number, y: number, dx: number, dy: number) => {
        for (let step = 0; step * 8 < Math.max(width, height) / 2; step += 1) {
          const position = at(x + dx * step * 8, y + dy * step * 8)
          if (position) return position
        }
        return centre
      }
      // In the immersive shell the timeline lies over the bottom of the map: labels stay above it.
      const covered = svg.closest('.app-shell--immersive') ? (parseFloat(getComputedStyle(svg).getPropertyValue('--timeline-height')) || 0) + 30 : 0
      const free = Math.max(height / 2, height - covered)
      const bottom = firstOnMap(width / 2, free - 16, 0, -1)
      const left = firstOnMap(12, height / 2, 1, 0)
      if (bottom && left) {
        // Orbcraft's label set (./labels, createMapLabels): the graticule's requests (graticuleLabelRequests) with the
        // label rules the old placement lacked: meridians at the bottom and top edges and parallels at the left and right
        // (edges 'split'), none where the meridians converge towards a pole or on a globe's limb, the seam's meridian on
        // both edges; each kept clear of the measured positions (markers) and of the others in one layout. Candidates
        // nearest the parallel at the bottom of the view and the meridian at its left come first, as before (lineCost 0:
        // the edges are only a fallback).
        const set = createMapLabels()
        for (const point of measure ? pointsRef.current : []) { const pixel = visible(point); if (inside(pixel)) set.marker(pixel[0], pixel[1], 6) }
        set.graticule(lines, frame.projection, {
          measure: text => [text.length * 6 + 4, 14], extent: [[0, 0], [width, free]],
          meridianLatitude: Math.max(-60, Math.min(60, bottom[1])), parallelLongitude: left[0],
          seamLabels: 'both', edges: 'split', inset: 4, lineCost: 0,
        })
        // The guides' own panel (scale bar, measurement) covers the bottom middle of the map.
        const panel = svg.nextElementSibling?.getBoundingClientRect(), origin = svg.getBoundingClientRect()
        const keepOut = panel && panel.width ? [[panel.left - origin.left, panel.top - origin.top, panel.right - origin.left, panel.bottom - origin.top] as const] : []
        for (const label of set.layout({ width, height: free, keepOut })) {
          const text = document.createElementNS('http://www.w3.org/2000/svg', 'text')
          text.setAttribute('x', label.x.toFixed(1))
          text.setAttribute('y', label.y.toFixed(1))
          text.setAttribute('class', 'map-guides__label map-guides__label--placed')
          text.textContent = label.request.data!.text
          labels.append(text)
        }
      }
    }

    // The measured positions, joined along the WGS84 geodesics whose lengths the panel gives (Orbcraft's geodesicLine
    // samples each leg every 50 km, so the map draws the ellipsoid's path, not the sphere's great circle between the ends).
    const markers = markersRef.current!
    markers.replaceChildren()
    const measured = measure ? pointsRef.current : []
    lineRef.current!.setAttribute('d', measured.length > 1 ? geoPath(frame.projection)(geodesicLine(ELLIPSOID, measured, { step: 50_000 })) ?? '' : '')
    for (const point of measured) {
      const pixel = visible(point)
      if (!pixel) continue
      const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle')
      circle.setAttribute('cx', pixel[0].toFixed(1))
      circle.setAttribute('cy', pixel[1].toFixed(1))
      circle.setAttribute('r', '4')
      markers.append(circle)
    }
  }

  function add(point: LonLat | null) {
    if (!point || pointsRef.current.length >= MAX_POINTS) return false
    setPoints(current => [...current, point])
    return true
  }

  const handle = useRef<MapGuidesHandle>({ draw: () => undefined, pick: () => false })
  handle.current.draw = draw
  handle.current.pick = (pixel) => {
    const frame = frameRef.current
    return measure && frame ? add(invertPoint(frame.projection, kind, pixel, visiblePointProjector(frame.projection))) : false
  }
  useLayoutEffect(() => {
    connect(handle.current)
    return () => connect(null)
  }, [connect])
  useLayoutEffect(() => {
    const frame = lastFrame()
    if (frame) draw(frame)
  })
  useEffect(() => { if (!measure) setPoints([]) }, [measure])

  const { legs, bearings, total } = measuredLegs(points)
  const zh = language === 'zh'
  return <>
    <svg ref={svgRef} className="map-guides" aria-hidden="true">
      <g ref={labelsRef} />
      <path ref={lineRef} className="map-guides__line" />
      <g ref={markersRef} className="map-guides__markers" />
    </svg>
    <div className="map-guides__panel">
      {measure && <section className="map-guides__measure" aria-label={t('Distance between reconstructed positions')}>
        <strong>{t('Distance between reconstructed positions')}</strong>
        <output aria-live="polite">{points.length < 2
          ? t('Click or tap the map to add positions ({count} of at least 2).', { count: points.length })
          : `${formatDistance(total, number)}${legs.length > 1 ? ` · ${t('{count} legs', { count: legs.length })}` : ''}`}</output>
        {legs.length > 0 && <ol className="map-guides__legs" aria-label={zh ? '各段距离与起始方位' : 'Leg lengths and initial bearings'}>
          {legs.map((leg, index) => <li key={index}>
            {formatDistance(leg, number)} · {zh ? '起始方位' : 'heading'} {formatBearing(bearings[index], zh)}
          </li>)}
        </ol>}
        <div className="map-guides__buttons">
          <button type="button" onClick={() => { const frame = frameRef.current; if (frame) add(invertPoint(frame.projection, kind, [frame.viewport.width / 2, frame.viewport.height / 2], visiblePointProjector(frame.projection))) }}>{t('Add view centre')}</button>
          <button type="button" disabled={!points.length} onClick={() => setPoints(current => current.slice(0, -1))}>{t('Remove last')}</button>
          <button type="button" disabled={!points.length} onClick={() => setPoints([])}>{t('Clear')}</button>
        </div>
        <small>{frameAgeMa === null
          ? t('Positions on the map at the requested age {age} Ma; no CAO2024 frame is shown.', { age: number(requestedAgeMa) })
          : t('Positions on the CAO2024 v2.4 reconstruction (Cao et al. 2024) at its {age} Ma frame, not present-day places.', { age: number(frameAgeMa) })}</small>
        <details>
          <summary>{zh ? '计算方法与局限' : 'Method and limits'}</summary>
          <small>{zh
            ? '按今天的 WGS84 椭球计算测地线长度；复原模型只给出经纬度，不给出地球过去的形状。'
            : 'Geodesic lengths on today’s WGS84 ellipsoid; the reconstruction gives latitudes and longitudes, not the Earth’s past shape.'}</small>
          <small>{zh
            ? '线条沿同一椭球测地线绘制；起始方位以复原模型的北极为北，不是今天的方向。'
            : 'The line follows the same ellipsoidal geodesics; headings are measured from the reconstruction’s north pole, not today’s directions.'}</small>
          <small>{t(coordinateMode === 'paleo'
            ? 'PBDB fossil palaeocoordinates may come from another reconstruction model and are not co-registered with this map.'
            : 'Fossil points now show modern collection coordinates, which are not aligned to this reconstruction.')}</small>
        </details>
      </section>}
      {scale && bar && <div className="map-guides__scale">
        <ScaleBar bar={bar} language={language} label={language === 'zh' ? '比例尺' : 'Scale'}
          format={metres => formatDistance(metres, number) + (bar.isotropic ? '' : ` · ${t('east–west at the view centre')}`)} />
        <small>{zh ? '比例尺：WGS84 平均半径 6,371 km 的球面' : 'Scale: a sphere of WGS84’s mean radius, 6,371 km'}</small>
      </div>}
    </div>
  </>
}
