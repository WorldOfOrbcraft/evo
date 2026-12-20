// node --test scripts/tree-search.test.mjs
// Name search over a tree: scientific, English and Chinese common names, prefixes, the path of a hit, and a source tree that is left alone.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createTreeSearch, treeSearchDocuments } from '../src/components/tree/treeSearch.ts'

const leaf = (id, name, extra = {}) => ({ id, name, firstAppearance: 50, lastAppearance: 0, children: [], extinct: false, ...extra })
const tree = {
  ...leaf('life', 'Life', { rank: 'root' }),
  children: [
    { ...leaf('mammalia', 'Mammalia', { commonName: 'Mammals', commonNameZh: '哺乳动物', rank: 'class' }), children: [
      leaf('equus', 'Equus', { commonName: 'Horses', commonNameZh: '马', rank: 'genus' }),
      leaf('rhinocerotidae', 'Rhinocerotidae', { commonName: 'Rhinoceroses', commonNameZh: '犀牛', rank: 'family' }),
    ] },
    leaf('aves', 'Aves', { commonName: 'Birds', commonNameZh: '鸟类', rank: 'class' }),
  ],
}

test('finds nodes by scientific name, common name, Chinese name and prefix', () => {
  const search = createTreeSearch(tree)
  assert.equal(search.size, 5)
  assert.equal(search.query('equus')[0].node.id, 'equus')
  assert.equal(search.query('horses')[0].node.id, 'equus')
  assert.equal(search.query('犀牛')[0].node.id, 'rhinocerotidae')
  assert.equal(search.query('rhino')[0].node.id, 'rhinocerotidae')
  assert.deepEqual(search.query('zzzz'), [])
  assert.deepEqual(search.query('   '), [])
})

test('a hit carries the path and names from the root', () => {
  const hit = createTreeSearch(tree).query('Equus')[0]
  assert.deepEqual(hit.path, ['life', 'mammalia', 'equus'])
  assert.deepEqual(hit.lineage, ['Life', 'Mammalia', 'Equus'])
})

test('the exact name ranks before a longer name containing it', () => {
  const ids = createTreeSearch(tree).query('mammal').map((hit) => hit.node.id)
  assert.equal(ids[0], 'mammalia')
})

test('duplicate ids are indexed once and the input is not changed', () => {
  const copy = structuredClone(tree)
  copy.children.push(leaf('equus', 'Equus again'))
  const before = JSON.stringify(copy)
  const { documents } = treeSearchDocuments(copy)
  assert.equal(documents.length, 5)
  assert.equal(JSON.stringify(copy), before)
})
