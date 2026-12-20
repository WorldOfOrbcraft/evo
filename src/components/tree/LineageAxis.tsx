import { useEffect, useMemo, useRef, useState } from 'react'
import { TimeAxis, type TimeAxisMarker } from '@dajiaohuang/orbcraft/react/content'
import { fromMa } from '@dajiaohuang/orbcraft/content'
import type { TreeNode } from '../../types/tree'
import { geologicalChronology } from '../../services/extinctionTime'

// The selected clade and its ancestors on the geological time axis: one bar per clade from its first to its last
// appearance (curated ranges, a fossil-record proxy: not divergence times), the ICS scale behind them, and the
// current map age as the cursor. Clicking the strip moves the shared clock.

interface Props {
  path: readonly TreeNode[]
  ageMa: number
  language: 'zh' | 'en'
  onAge: (ageMa: number) => void
  onPick: (nodeId: string) => void
  label: (node: TreeNode) => string
}

const MA = 1e6

export function LineageAxis({ path, ageMa, language, onAge, onPick, label }: Props) {
  const zh = language === 'zh'
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(360)
  useEffect(() => {
    const element = box.current
    if (!element) return
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(220, Math.floor(entry.contentRect.width))))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  const ranged = useMemo(() => path.filter((node) => node.rangeEvidenceLevel !== 'withheld-no-range-evidence'), [path])
  const withheld = path.length - ranged.length
  const markers = useMemo<TimeAxisMarker[]>(() => ranged.map((node, index) => {
    const range = fromMa(node.firstAppearance, node.lastAppearance)
    return {
      id: node.id,
      older: range.older,
      younger: range.younger,
      label: `${label(node)} · ${node.firstAppearance}–${node.lastAppearance || (zh ? '今' : 'present')} Ma`,
      lane: `${index}`,
      color: node.extinct ? '#8b949e' : '#58a6ff',
    }
  }), [ranged, label, zh])
  const window = useMemo(() => {
    const oldest = Math.max(1, ...ranged.map((node) => node.firstAppearance), ageMa)
    return { older: oldest * 1.05 * MA, younger: 0 }
  }, [ranged, ageMa])
  if (!ranged.length) return null
  return (
    <div className="tree-lineage-axis" ref={box} role="group" aria-label={zh ? '所选谱系的年代范围' : 'Age ranges of the selected lineage'}>
      <TimeAxis
        window={window}
        width={width}
        scales={[geologicalChronology]}
        markers={markers}
        stackMarkers={Math.min(8, ranged.length)}
        laneHeight={12}
        bandHeight={14}
        cursor={ageMa * MA}
        onCursorChange={(bp) => onAge(bp / MA)}
        onMarkerSelect={onPick}
        language={language}
        ariaLabel={zh ? '所选谱系的年代范围' : 'Age ranges of the selected lineage'}
      />
      <p>
        {zh
          ? `${ranged.length} 个类群：条形是整理过的首现—末现范围，是化石记录的代理，不是分歧时间。`
          : `${ranged.length} clades: bars are curated first–last appearance ranges, a fossil-record proxy rather than divergence times.`}
        {withheld > 0 && (zh ? ` ${withheld} 个祖先没有范围证据，未画出。` : ` ${withheld} ancestor${withheld > 1 ? 's' : ''} without range evidence not drawn.`)}
      </p>
    </div>
  )
}
