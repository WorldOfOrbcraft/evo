// node --test scripts/tree-turnover.test.mjs
// Clade turnover over a tree: present clades at an age, first and last appearances within an interval (boundaries
// assigned as the ICS reads them), stepping the clock between appearances, withheld ranges and a source tree left alone.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createTreeTurnover } from '../src/components/tree/treeTurnover.ts'

const node = (id, firstAppearance, lastAppearance, extra = {}) => ({ id, name: id, firstAppearance, lastAppearance, children: [], extinct: lastAppearance > 0, ...extra })
const tree = {
  ...node('life', 541, 0, { extinct: false }),
  children: [
    { ...node('dinosauria', 233, 66), children: [node('tyrannosauridae', 80, 66), node('aves', 72, 0, { extinct: false })] },
    { ...node('mammalia', 178, 0, { extinct: false }), children: [node('primates', 66, 0, { extinct: false }), node('mystery', 0, 0, { rangeEvidenceLevel: 'withheld-no-range-evidence' })] },
    node('trilobita', 521, 251.902),
  ],
}
// The Danian and Maastrichtian (Ma).
const DANIAN = { eag: 66, lag: 61.6 }
const MAASTRICHTIAN = { eag: 72.1, lag: 66 }

test('present clades are those whose range holds the age, closed at both ends', () => {
  const turnover = createTreeTurnover(tree)
  assert.equal(turnover.ranged, 7)
  assert.equal(turnover.withheld, 1)
  const ids = (nodes) => nodes.map((entry) => entry.id).sort()
  assert.deepEqual(ids(turnover.at(100).present), ['dinosauria', 'life', 'mammalia'])
  assert.deepEqual(ids(turnover.at(66).present), ['aves', 'dinosauria', 'life', 'mammalia', 'primates', 'tyrannosauridae'])
  assert.deepEqual(ids(turnover.at(10).present), ['aves', 'life', 'mammalia', 'primates'])
  assert.deepEqual(turnover.at(10).first, [])
})

test('a first appearance on a boundary opens the younger unit, a last appearance closes the older one', () => {
  const turnover = createTreeTurnover(tree)
  const danian = turnover.at(63, DANIAN)
  assert.deepEqual(danian.first.map((entry) => entry.id), ['primates'])
  assert.deepEqual(danian.last, [])
  const maastrichtian = turnover.at(70, MAASTRICHTIAN)
  assert.deepEqual(maastrichtian.first.map((entry) => entry.id), ['aves'])
  assert.deepEqual(maastrichtian.last.map((entry) => entry.id), ['dinosauria', 'tyrannosauridae'])
})

test('extant clades have no last appearance and withheld clades never appear', () => {
  const turnover = createTreeTurnover(tree)
  const recent = turnover.at(0, { eag: 0.0117, lag: 0 })
  assert.deepEqual(recent.last, [])
  assert.ok(!recent.present.some((entry) => entry.id === 'mystery'))
})

test('steps move to the nearest older or younger first or last appearance', () => {
  const turnover = createTreeTurnover(tree)
  assert.equal(turnover.step(100, 'older'), 178)
  assert.equal(turnover.step(100, 'younger'), 80)
  assert.equal(turnover.step(66, 'older'), 72)
  assert.equal(turnover.step(66, 'younger'), null)
  assert.equal(turnover.step(541, 'older'), null)
  assert.equal(turnover.step(1000, 'younger'), 541)
  assert.equal(turnover.step(251.902, 'younger'), 233)
})

test('the source tree is left alone', () => {
  const before = JSON.stringify(tree)
  createTreeTurnover(tree).at(70, MAASTRICHTIAN)
  assert.equal(JSON.stringify(tree), before)
})
