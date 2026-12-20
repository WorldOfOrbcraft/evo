import { createTimeIndex, type TimeIndex } from '@dajiaohuang/orbcraft/content'
import type { TreeNode } from '../../types/tree'

// Turnover of the clades on one tree around an age: which clades are present, which first appear and which last
// appear within an interval, and the nearest older or younger first or last appearance to step the clock to.
// The ages are the tree's curated first and last appearances (a fossil-record proxy, not divergence times); clades
// without range evidence are counted apart, never placed. Orbcraft's time index (createTimeIndex, closed bounds,
// years BP) answers the interval queries; nothing here reads or changes the tree itself.

const MA = 1e6

export interface TurnoverInterval {
  /** Older bound, Ma. */
  eag: number
  /** Younger bound, Ma. */
  lag: number
}

export interface TreeTurnoverAt {
  /** Clades whose range contains the age (closed bounds, as the tree's dimming). */
  present: TreeNode[]
  /** Clades whose first appearance lies in (lag, eag]: a first appearance on a boundary opens the younger interval. */
  first: TreeNode[]
  /** Extinct clades whose last appearance lies in [lag, eag): a last appearance on a boundary closes the older one. */
  last: TreeNode[]
}

export interface TreeTurnover {
  /** Clades with a range. */
  ranged: number
  /** Clades without range evidence, left out of every answer. */
  withheld: number
  at(ageMa: number, interval?: TurnoverInterval | null): TreeTurnoverAt
  /** The nearest first or last appearance strictly older (`'older'`) or younger than the age, in Ma, or null. */
  step(ageMa: number, direction: 'older' | 'younger'): number | null
}

function hasRange(node: TreeNode): boolean {
  return node.rangeEvidenceLevel !== 'withheld-no-range-evidence'
    && Number.isFinite(node.firstAppearance) && Number.isFinite(node.lastAppearance) && node.firstAppearance >= node.lastAppearance
}

/** Each clade once (the first occurrence of an id, depth first), split into ranged and withheld. */
function clades(root: TreeNode): { ranged: TreeNode[]; withheld: number } {
  const seen = new Set<string>(), ranged: TreeNode[] = []
  let withheld = 0
  const visit = (node: TreeNode) => {
    if (!seen.has(node.id)) {
      seen.add(node.id)
      if (hasRange(node)) ranged.push(node)
      else withheld++
    }
    for (const child of node.children ?? []) visit(child)
  }
  visit(root)
  return { ranged, withheld }
}

const byFirst = (left: TreeNode, right: TreeNode) => right.firstAppearance - left.firstAppearance || left.name.localeCompare(right.name, 'en')
const byLast = (left: TreeNode, right: TreeNode) => right.lastAppearance - left.lastAppearance || left.name.localeCompare(right.name, 'en')

export function createTreeTurnover(root: TreeNode): TreeTurnover {
  const { ranged, withheld } = clades(root)
  const extinct = ranged.filter((node) => node.extinct && node.lastAppearance > 0)
  const present: TimeIndex<TreeNode> = createTimeIndex(ranged, (node) => ({ older: node.firstAppearance * MA, younger: node.lastAppearance * MA }))
  const origins: TimeIndex<TreeNode> = createTimeIndex(ranged, (node) => ({ older: node.firstAppearance * MA, younger: node.firstAppearance * MA }))
  const ends: TimeIndex<TreeNode> = createTimeIndex(extinct, (node) => ({ older: node.lastAppearance * MA, younger: node.lastAppearance * MA }))
  // Every first and last appearance once, youngest first, for stepping the clock.
  const marks = [...new Set([...ranged.map((node) => node.firstAppearance), ...extinct.map((node) => node.lastAppearance)])].sort((a, b) => a - b)
  return {
    ranged: ranged.length,
    withheld,
    at(ageMa, interval) {
      const result: TreeTurnoverAt = { present: present.at(ageMa * MA), first: [], last: [] }
      if (interval) {
        result.first = origins.overlapping(interval.eag * MA, interval.lag * MA).filter((node) => node.firstAppearance > interval.lag).sort(byFirst)
        result.last = ends.overlapping(interval.eag * MA, interval.lag * MA).filter((node) => node.lastAppearance < interval.eag).sort(byLast)
      }
      return result
    },
    step(ageMa, direction) {
      // Binary search for the first mark not younger than the age.
      let low = 0, high = marks.length
      while (low < high) {
        const middle = (low + high) >> 1
        if (marks[middle] < ageMa) low = middle + 1
        else high = middle
      }
      if (direction === 'younger') return low > 0 ? marks[low - 1] : null
      const next = marks[low] === ageMa ? low + 1 : low
      return next < marks.length ? marks[next] : null
    },
  }
}
