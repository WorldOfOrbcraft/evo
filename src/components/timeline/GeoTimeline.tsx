import { useRef, useCallback, useEffect, useMemo, useState } from 'react'
import { frameCoalesce, frameLoop, throttle } from '@dajiaohuang/orbcraft/data/concurrency'
import { formatAgeValue, fromBP, fromMa, localized, visibleChronoBands, zoomWindow } from '@dajiaohuang/orbcraft/content'
import type { TimeWindow } from '@dajiaohuang/orbcraft/content'
import { useAppStore } from '../../store'
import { EARTH_HISTORY_TOTAL_MA, PHANEROZOIC_TOTAL_MA } from '../../constants'
import eventsData from '../../../data/events~timeline.json'
import { timeScaleUnits } from '../../services/geology'
import { extinctionAnchor, extinctionOutlines, geologicalChronology, mergeExtinctionTimeline } from '../../services/extinctionTime'
import { useI18n } from '../../i18n'
import { buildRouteHash } from '../../utils/routing'
import { OrbClimateLabLauncher } from './OrbClimateLabLauncher'

const TIMELINE_HEIGHT = 132
const PADDING_X = 8
const TRACK_TOP = 36
const TRACK_HEIGHT = 11
const MARKER_Y = 115
const events = mergeExtinctionTimeline(eventsData)
const eventsById = new Map(events.map(event => [event.id, event]))
const eventGroups = [...new Set(events.map(event => event.category))]
  .map(category => [category, events.filter(event => event.category === category)] as const)
const extinctionMarkers = extinctionOutlines.map(event => ({ event, bp: extinctionAnchor(event) }))

export function GeoTimeline() {
  const { language, t } = useI18n()
  const currentAge = useAppStore((s) => s.currentAge)
  const currentPeriod = useAppStore((s) => s.currentPeriod)
  const currentEpoch = useAppStore((s) => s.currentEpoch)
  const currentAgeUnit = useAppStore((s) => s.currentAgeUnit)
  const currentSubage = useAppStore((s) => s.currentSubage)
  const currentSubepoch = useAppStore((s) => s.currentSubepoch)
  const currentSubperiod = useAppStore((s) => s.currentSubperiod)
  const currentEra = useAppStore((s) => s.currentEra)
  const currentEon = useAppStore((s) => s.currentEon)
  const setTime = useAppStore((s) => s.setTime)
  const setTimelineInteracting = useAppStore((s) => s.setTimelineInteracting)
  const svgRef = useRef<SVGSVGElement>(null)
  const [dragging, setDragging] = useState(false)
  const [width, setWidth] = useState(800)
  const [scaleMode, setScaleMode] = useState<'earth' | 'phanerozoic'>(() => (
    currentAge > PHANEROZOIC_TOTAL_MA ? 'earth' : 'phanerozoic'
  ))
  const [zoomed, setZoomed] = useState<TimeWindow | null>(null)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(10)
  const playbackAgeRef = useRef(currentAge)
  const [interactionAge, setInteractionAge] = useState<number | null>(null)
  // Drags and playback commit the store's age at most every 120 ms; the handle moves every frame.
  const [commitTime] = useState(() => throttle((age: number) => useAppStore.getState().setTime(age), 120))
  useEffect(() => () => commitTime.cancel(), [commitTime])
  const commitNow = useCallback((age: number) => { commitTime.cancel(); setTime(age) }, [commitTime, setTime])
  const activePointerId = useRef<number | null>(null)
  const displayedAge = interactionAge ?? currentAge

  const activeScaleMode = currentAge > PHANEROZOIC_TOTAL_MA ? 'earth' : scaleMode
  const totalMa = activeScaleMode === 'earth' ? EARTH_HISTORY_TOTAL_MA : PHANEROZOIC_TOTAL_MA
  const displayedBp = fromMa(displayedAge).older
  const limit = fromMa(totalMa, 0)
  const span = zoomed ? Math.min(zoomed.older - zoomed.younger, limit.older) : limit.older
  const younger = Math.max(0, Math.min(zoomed?.younger ?? 0, limit.older - span))
  const older = younger + span
  const cursorVisible = displayedBp >= younger && displayedBp <= older
  const zoomAnchor = cursorVisible ? displayedBp : (older + younger) / 2
  useEffect(() => {
    const bp = fromMa(currentAge).older
    setZoomed(current => {
      if (!current || (bp >= current.younger && bp <= current.older)) return current
      const span = Math.min(current.older - current.younger, limit.older)
      const younger = Math.max(0, Math.min(bp - span / 2, limit.older - span))
      return { older: younger + span, younger }
    })
  }, [currentAge, limit.older])

  const ageToX = useCallback((age: number, width: number) => {
    const fraction = (older - fromMa(age).older) / span
    return PADDING_X + fraction * (width - PADDING_X * 2)
  }, [older, span])

  const xToAge = useCallback((x: number, width: number) => {
    const ratio = (x - PADDING_X) / Math.max(1, width - PADDING_X * 2)
    return fromBP(older - Math.max(0, Math.min(1, ratio)) * span, 'Ma')
  }, [older, span])

  const changeZoom = useCallback((factor: number, anchor: number) => {
    const next = zoomWindow({ older, younger }, anchor, factor, {}, { older: limit.older, younger: 0 })
    if (next.older - next.younger >= 1) setZoomed(next)
  }, [older, younger, limit.older])

  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return
    const wheel = (event: WheelEvent) => {
      event.preventDefault()
      const rect = svg.getBoundingClientRect()
      const anchor = fromMa(xToAge(event.clientX - rect.left, rect.width)).older
      changeZoom(event.deltaY < 0 ? 1.5 : 1 / 1.5, anchor)
    }
    svg.addEventListener('wheel', wheel, { passive: false })
    return () => svg.removeEventListener('wheel', wheel)
  }, [changeZoom, xToAge])

  // Pointer moves are coalesced to one layout read per frame, with the latest position.
  const movePointer = useMemo(() => frameCoalesce((clientX: number) => {
    if (!svgRef.current) return
    const rect = svgRef.current.getBoundingClientRect()
    const age = xToAge(clientX - rect.left, rect.width)
    playbackAgeRef.current = age
    setInteractionAge(age)
    commitTime(age)
  }), [xToAge, commitTime])
  useEffect(() => () => movePointer.cancel(), [movePointer])

  const handlePointerMove = useCallback((e: PointerEvent) => {
    if (e.pointerId !== activePointerId.current || !svgRef.current) return
    movePointer(e.clientX)
  }, [movePointer])

  const handlePointerUp = useCallback((event: PointerEvent) => {
    if (event.pointerId !== activePointerId.current) return
    activePointerId.current = null
    movePointer.cancel()
    if (svgRef.current && event.type !== 'pointercancel') {
      const rect = svgRef.current.getBoundingClientRect()
      playbackAgeRef.current = xToAge(event.clientX - rect.left, rect.width)
    }
    commitNow(playbackAgeRef.current)
    setInteractionAge(null)
    setDragging(false)
  }, [commitNow, movePointer, xToAge])

  useEffect(() => {
    if (!dragging) return
    window.addEventListener('pointermove', handlePointerMove)
    window.addEventListener('pointerup', handlePointerUp)
    window.addEventListener('pointercancel', handlePointerUp)
    return () => {
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', handlePointerUp)
      window.removeEventListener('pointercancel', handlePointerUp)
    }
  }, [dragging, handlePointerMove, handlePointerUp])

  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return
    const updateWidth = frameCoalesce(() => setWidth(svg.clientWidth || 800))
    const observer = new ResizeObserver(() => updateWidth())
    observer.observe(svg)
    updateWidth()
    return () => { observer.disconnect(); updateWidth.cancel() }
  }, [])

  useEffect(() => { if (!dragging && !playing) playbackAgeRef.current = currentAge }, [currentAge, dragging, playing])
  useEffect(() => {
    setTimelineInteracting(dragging || playing)
    return () => setTimelineInteracting(false)
  }, [dragging, playing, setTimelineInteracting])
  useEffect(() => {
    if (!playing) return
    // One step per frame until the present is reached; elapsed time is capped at 100 ms.
    const loop = frameLoop((elapsedMs) => {
      const nextAge = Math.max(0, playbackAgeRef.current - speed * Math.min(elapsedMs / 1000, 0.1))
      playbackAgeRef.current = nextAge
      setInteractionAge(nextAge)
      if (nextAge > 0) { commitTime(nextAge); return true }
      commitNow(0); setPlaying(false); setInteractionAge(null)
      return false
    })
    return () => loop.stop()
  }, [playing, commitNow, commitTime, speed])

  const handleTrackClick = useCallback((e: React.PointerEvent) => {
    if (!svgRef.current || activePointerId.current !== null || e.button !== 0 || !e.isPrimary) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    activePointerId.current = e.pointerId
    const rect = svgRef.current.getBoundingClientRect()
    const x = e.clientX - rect.left
    const age = xToAge(x, rect.width)
    playbackAgeRef.current = age
    setPlaying(false)
    setDragging(true)
    setInteractionAge(age)
    commitNow(age)
  }, [xToAge, commitNow])

  const handleX = ageToX(displayedAge, width)

  const bands = useMemo(() => visibleChronoBands(
    geologicalChronology, { older, younger }, width - PADDING_X * 2, { minPixels: 18 },
  ).bands, [older, younger, width])
  const eventOptions = useMemo(() => eventGroups.map(([category, events]) => <optgroup key={category} label={t(category)}>
    {events.map(event => <option value={event.id} key={event.id}>{language === 'zh' ? event.titleZh : event.title}</option>)}
  </optgroup>), [t, language])
  const ageLabel = formatAgeValue(displayedBp, displayedAge >= 1000 ? 'Ga' : displayedAge < 1 ? 'ka' : 'Ma', language)
  const finestUnitName = currentSubage ?? currentAgeUnit ?? currentSubepoch ?? currentEpoch ?? currentSubperiod ?? currentPeriod ?? currentEra ?? currentEon ?? 'Deep time'
  const finestUnit = timeScaleUnits.find((unit) => unit.nam === finestUnitName)
  const localizedFinestUnit = language === 'zh' ? (finestUnit?.namZh ?? t(finestUnitName)) : finestUnitName

  return (
    <div style={{ height: '100%', width: '100%', position: 'relative', userSelect: 'none' }}>
      <div className="timeline-controls" onPointerDown={(event) => event.stopPropagation()}>
        <button onClick={() => {
          if (playing) { commitNow(playbackAgeRef.current); setInteractionAge(null) }
          setPlaying((value) => !value)
        }} aria-label={t(playing ? 'Pause geological time playback' : 'Play toward the present')}>{playing ? 'Ⅱ' : '▶'}</button>
        <label><span>Ma</span><input aria-label={language === 'zh' ? '年代（百万年前）' : 'Age in millions of years'} type="number" min="0" max={EARTH_HISTORY_TOTAL_MA} step="any" value={Number(displayedAge.toFixed(6))} onChange={(event) => {
          const age = event.target.valueAsNumber
          if (!Number.isFinite(age)) return
          setPlaying(false); setInteractionAge(null); commitNow(age)
        }} /></label>
        <label><span>{t('speed')}</span><select value={speed} onChange={(event) => setSpeed(Number(event.target.value))}><option value={1}>1 Ma/s</option><option value={10}>10 Ma/s</option><option value={50}>50 Ma/s</option><option value={200}>200 Ma/s</option></select></label>
        <label className="timeline-event-jump"><span>{t('event')}</span><select value="" onChange={(event) => {
          const selected = eventsById.get(event.target.value)
          if (!selected) return
          const marker = extinctionMarkers.find(({ event }) => event.id === selected.id)
          const age = marker ? fromBP(marker.bp, 'Ma') : (selected.startAge + selected.endAge) / 2
          setPlaying(false)
          setInteractionAge(null)
          commitNow(age)
          if (age > PHANEROZOIC_TOTAL_MA) setScaleMode('earth')
        }}><option value="">{t('Jump to…')}</option>{eventOptions}</select></label>
        <OrbClimateLabLauncher ageMa={displayedAge} />
      </div>
      <div className="timeline-scale-switch" role="group" aria-label={t('Timeline scale')}>
        <button aria-label={language === 'zh' ? '拉远地质时间轴' : 'Zoom out geological timeline'} onClick={() => changeZoom(0.5, zoomAnchor)}>−</button>
        <button aria-label={language === 'zh' ? '放大地质时间轴' : 'Zoom in geological timeline'} onClick={() => changeZoom(2, zoomAnchor)}>+</button>
        <button className={activeScaleMode === 'earth' ? 'is-active' : ''} onClick={() => { setZoomed(null); setScaleMode('earth') }}>{formatAgeValue(fromMa(EARTH_HISTORY_TOTAL_MA).older, 'Ga', language)}</button>
        <button className={activeScaleMode === 'phanerozoic' ? 'is-active' : ''} onClick={() => {
          if (currentAge >= PHANEROZOIC_TOTAL_MA) setTime(PHANEROZOIC_TOTAL_MA - 0.001)
          setZoomed(null)
          setScaleMode('phanerozoic')
        }}>{formatAgeValue(fromMa(PHANEROZOIC_TOTAL_MA).older, 'Ma', language)}</button>
      </div>
      <svg
        ref={svgRef}
        style={{ display: 'block', width: '100%', height: TIMELINE_HEIGHT, cursor: dragging ? 'ew-resize' : 'default', touchAction: 'none' }}
        onPointerDown={handleTrackClick}
      >
        <title>{t('Geological time control. Current context: {context}.', { context: localizedFinestUnit })}</title>
        <rect x={0} y={0} width="100%" height="100%" fill="transparent" />
        {bands.map(({ unit, row, start, end }) => {
          const x = PADDING_X + start
          const y = TRACK_TOP + row * TRACK_HEIGHT
          const bandWidth = end - start
          if (bandWidth <= 0) return null
          const name = localized(unit.name, language)
          return <g key={unit.id} data-rank={unit.rank}>
            <title>{name}</title>
            <rect x={x} y={y} width={bandWidth} height={TRACK_HEIGHT}
              fill={unit.color ?? 'var(--oc-surface)'} stroke="var(--oc-surface)" strokeWidth={0.5} />
            {bandWidth >= 20 && <text x={x + bandWidth / 2} y={y + 8} textAnchor="middle"
              fill="#13211d" stroke="#fff" strokeWidth={0.45} paintOrder="stroke" fontSize={9} fontFamily="var(--oc-font-sans)">
              {bandWidth >= name.length * (language === 'zh' ? 10 : 5) + 6
                ? name : unit.abbreviation?.slice(0, 4)}
            </text>}
          </g>
        })}
        {extinctionMarkers.filter(({ bp }) => bp >= younger && bp <= older).map(({ event, bp }, index) => {
          const x = ageToX(fromBP(bp, 'Ma'), width)
          const y = MARKER_Y + (index % 2 ? 0 : -6)
          const label = localized(event.title, language)
          return <a className="timeline-extinction-marker" key={event.id} aria-label={label}
            href={buildRouteHash('extinctions', { id: event.id })} onPointerDown={event => event.stopPropagation()}>
            <title>{label}</title>
            <circle cx={x} cy={y} r={6} fill="transparent" />
            <circle cx={x} cy={y} r={3.3} fill="var(--oc-danger)" stroke="var(--oc-surface)" strokeWidth={1} />
          </a>
        })}
        {cursorVisible && <>
        <line
          x1={handleX}
          y1={TRACK_TOP - 3}
          x2={handleX}
          y2={TIMELINE_HEIGHT - 10}
          stroke="var(--oc-accent)"
          strokeWidth={2}
          style={{ pointerEvents: 'none' }}
        />
        <circle
          cx={handleX}
          cy={TIMELINE_HEIGHT - 10}
          r={5}
          fill="var(--oc-accent)"
          stroke="var(--oc-text)"
          strokeWidth={2}
          style={{ cursor: 'ew-resize' }}
        />
        <text
          x={Math.min(width - 52, Math.max(52, handleX))}
          y={33}
          textAnchor="middle"
          fill="var(--oc-text)"
          fontSize={12}
          fontWeight={600}
          fontFamily="var(--oc-font-mono)"
          style={{ pointerEvents: 'none' }}
        >
          {ageLabel}
        </text>
        </>}
      </svg>
    </div>
  )
}
