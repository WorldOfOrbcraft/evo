import { useRef } from 'react'

// The divider of the palaeo-terrain comparison: a vertical bar the reader drags (or moves with the arrow keys) to show
// one frame on its left and another on its right. It only reports a position in per cent of the map's width.

interface Props {
  split: number
  onSplit: (percent: number) => void
  left: string
  right: string
  label: string
}

const clamp = (value: number) => Math.max(2, Math.min(98, value))

export function TerrainDivider({ split, onSplit, left, right, label }: Props) {
  const bar = useRef<HTMLDivElement>(null)
  const move = (clientX: number) => {
    const host = bar.current?.parentElement?.getBoundingClientRect()
    if (host && host.width > 0) onSplit(clamp((clientX - host.left) / host.width * 100))
  }
  return <>
    <span className="projected-map__terrain-caption" data-side="left" style={{ left: 8 }}>{left}</span>
    <span className="projected-map__terrain-caption" data-side="right" style={{ right: 8 }}>{right}</span>
    <div
      ref={bar} className="projected-map__divider" role="slider" tabIndex={0} aria-label={label} aria-orientation="horizontal"
      aria-valuemin={2} aria-valuemax={98} aria-valuenow={Math.round(split)} aria-valuetext={`${left} | ${right}`}
      style={{ left: `${split}%` }}
      onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); event.stopPropagation(); move(event.clientX) }}
      onPointerMove={(event) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) move(event.clientX) }}
      onKeyDown={(event) => {
        const step = event.shiftKey ? 10 : 2
        if (event.key === 'ArrowLeft') { event.preventDefault(); onSplit(clamp(split - step)) }
        else if (event.key === 'ArrowRight') { event.preventDefault(); onSplit(clamp(split + step)) }
        else if (event.key === 'Home') { event.preventDefault(); onSplit(2) }
        else if (event.key === 'End') { event.preventDefault(); onSplit(98) }
      }}
    ><i aria-hidden="true">⇆</i></div>
  </>
}
