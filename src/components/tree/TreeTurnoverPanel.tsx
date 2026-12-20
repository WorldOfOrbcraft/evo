import { useMemo } from 'react'
import type { TreeNode } from '../../types/tree'
import type { GeoInterval } from '../../types'
import { resolveTimeUnit } from '../../services/geology'
import { createTreeTurnover } from './treeTurnover'

// Turnover at the shared clock's age for the tree on screen: the ICS stage (or the finest unit that holds the age),
// the clades present, and those that first or last appear within that unit, each a link that locates the clade.
// Two buttons move the clock to the nearest older or younger first or last appearance of a clade on this tree.
// Ages are the curated ranges the tree draws (a fossil-record proxy, not divergence times).

interface Props {
  root: TreeNode
  ageMa: number
  language: 'zh' | 'en'
  label: (node: TreeNode) => string
  onAge: (ageMa: number) => void
  onPick: (nodeId: string) => void
}

const UNIT_LEVELS: GeoInterval['itp'][] = ['age', 'epoch', 'period']
const LIST_LIMIT = 12

function unitAt(ageMa: number): GeoInterval | null {
  for (const level of UNIT_LEVELS) {
    const unit = resolveTimeUnit(ageMa, level)
    if (unit) return unit
  }
  return null
}

const formatMa = (value: number) => `${Number(value.toFixed(value < 10 ? 2 : 1))} Ma`

export function TreeTurnoverPanel({ root, ageMa, language, label, onAge, onPick }: Props) {
  const zh = language === 'zh'
  const turnover = useMemo(() => createTreeTurnover(root), [root])
  const unit = useMemo(() => unitAt(ageMa), [ageMa])
  const now = useMemo(() => turnover.at(ageMa, unit), [turnover, ageMa, unit])
  const older = turnover.step(ageMa, 'older')
  const younger = turnover.step(ageMa, 'younger')
  const unitName = unit ? (zh ? unit.namZh ?? unit.nam : unit.nam) : null
  const list = (nodes: TreeNode[], sign: string, age: (node: TreeNode) => number) => (
    <ul>
      {nodes.slice(0, LIST_LIMIT).map((node) => (
        <li key={node.id}>
          <button type="button" onClick={() => onPick(node.id)}>
            <span aria-hidden="true">{sign}</span> {label(node)}{node.extinct ? ' †' : ''} <small>{formatMa(age(node))}</small>
          </button>
        </li>
      ))}
      {nodes.length > LIST_LIMIT && <li><small>{zh ? `另有 ${nodes.length - LIST_LIMIT} 个` : `${nodes.length - LIST_LIMIT} more`}</small></li>}
    </ul>
  )
  return (
    <details className="tree-turnover">
      <summary>
        {zh
          ? `${formatMa(ageMa)} · ${now.present.length} 个类群 · 首现 ${now.first.length} · 末现 ${now.last.length}`
          : `${formatMa(ageMa)} · ${now.present.length} present · +${now.first.length} / †${now.last.length}`}
      </summary>
      <div className="tree-turnover__body" role="group" aria-label={zh ? '此时的类群更替' : 'Clade turnover at this age'}>
        <p>
          {unit && unitName
            ? (zh
              ? `${unitName}（${formatMa(unit.eag)}–${formatMa(unit.lag)}）：此树有 ${now.present.length} 个类群在 ${formatMa(ageMa)} 有记录。`
              : `${unitName} (${formatMa(unit.eag)}–${formatMa(unit.lag)}): ${now.present.length} clades on this tree are recorded at ${formatMa(ageMa)}.`)
            : (zh ? `此树有 ${now.present.length} 个类群在 ${formatMa(ageMa)} 有记录。` : `${now.present.length} clades on this tree are recorded at ${formatMa(ageMa)}.`)}
        </p>
        <div className="tree-turnover__steps">
          <button type="button" disabled={older === null} onClick={() => { if (older !== null) onAge(older) }}
            aria-label={zh ? '移到更早的一次首现或末现' : 'Move to the next older first or last appearance'}>
            ◀ {older === null ? (zh ? '无' : 'none') : formatMa(older)}
          </button>
          <span>{zh ? '首现或末现' : 'first or last appearance'}</span>
          <button type="button" disabled={younger === null} onClick={() => { if (younger !== null) onAge(younger) }}
            aria-label={zh ? '移到更晚的一次首现或末现' : 'Move to the next younger first or last appearance'}>
            {younger === null ? (zh ? '无' : 'none') : formatMa(younger)} ▶
          </button>
        </div>
        {unit && <div className="tree-turnover__lists">
          <section>
            <h4>{zh ? `${unitName}首现（${now.first.length}）` : `First appear in the ${unitName} (${now.first.length})`}</h4>
            {now.first.length ? list(now.first, '+', (node) => node.firstAppearance) : <p>{zh ? '无' : 'None'}</p>}
          </section>
          <section>
            <h4>{zh ? `${unitName}末现（${now.last.length}）` : `Last appear in the ${unitName} (${now.last.length})`}</h4>
            {now.last.length ? list(now.last, '†', (node) => node.lastAppearance) : <p>{zh ? '无' : 'None'}</p>}
          </section>
        </div>}
        <p className="tree-turnover__note">
          {zh
            ? '依据整理过的首现—末现范围，是化石记录的代理，不是分歧时间；末现只计已灭绝类群。'
            : 'From curated first–last appearance ranges, a fossil-record proxy rather than divergence times; last appearances count extinct clades only.'}
          {turnover.withheld > 0 && (zh ? ` ${turnover.withheld} 个类群没有范围证据，未计入。` : ` ${turnover.withheld} clade${turnover.withheld > 1 ? 's' : ''} without range evidence not counted.`)}
        </p>
      </div>
    </details>
  )
}
