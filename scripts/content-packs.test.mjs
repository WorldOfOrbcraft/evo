import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { gzipSync, gunzipSync } from 'node:zlib'
import { test } from 'node:test'
import { buildLedger, fromMa, indexChronoScale, measureKey, resolveChronoUnits, visibleChronoBands } from '@dajiaohuang/orbcraft/content'
import { icsScale } from '../config/chrono-scale.mjs'
import { extinctionEvents } from '../config/extinction-content.mjs'
import { projectCatalogueDocument } from './catalogue-documents.mjs'
import { validateEvoContent } from './content-packs.mjs'

function sourceRow(value) {
  const bytes = Buffer.from(JSON.stringify(value))
  return { sha256: createHash('sha256').update(bytes).digest('hex'), body: gzipSync(bytes).toString('base64') }
}

test('published packs validate and the scale retains both subperiod and subepoch hierarchy', () => {
  assert.deepEqual(validateEvoContent(), [])
  const chronology = indexChronoScale(icsScale)
  const carboniferous = resolveChronoUnits(chronology, fromMa(320).older)
  assert.equal(carboniferous.period.id, 'period:carboniferous')
  assert.equal(carboniferous.subperiod.id, 'subperiod:pennsylvanian')
  assert.equal(carboniferous.epoch.parent, carboniferous.subperiod.id)
  const holocene = resolveChronoUnits(chronology, fromMa(0.006).older)
  assert.equal(holocene.subepoch.id, 'subepoch:middle-holocene')
  assert.equal(holocene.age.parent, holocene.subepoch.id)
  assert.ok(visibleChronoBands(chronology, fromMa(0.012, 0), 500).ranks.includes('age'))
})

test('application-data projection preserves event identity and binds manifest counts and hashes to the served bytes', () => {
  const baseline = sourceRow([
    { id: 'end-permian-extinction', category: 'extinction', title: 'Existing record' },
    { id: 'legacy', category: 'climate' },
  ])
  const sourceManifest = sourceRow({ records: { evolutionEvents: 2, timeScaleUnits: 165 }, checksums: { 'other.json': 'historical' } })
  const events = projectCatalogueDocument('events.json', baseline)
  const data = JSON.parse(gunzipSync(events.body))
  assert.equal(data.length, extinctionEvents.length + 1)
  assert.equal(data[0].title, 'Existing record')
  assert.equal(data[0].settlement.ref, 'evo:event:end-permian-extinction')
  assert.equal(data[1].id, 'legacy')
  assert.deepEqual(data, JSON.parse(projectCatalogueDocument('events.json', sourceRow(data)).json))
  const manifest = JSON.parse(projectCatalogueDocument('manifest.json', sourceManifest, baseline).json)
  assert.equal(manifest.records.evolutionEvents, data.length)
  assert.equal(manifest.records.timeScaleUnits, icsScale.units.length)
  assert.equal(manifest.checksums['data/events.json'], events.sha256)
  assert.equal(manifest.checksums['data/time-scale.json'], projectCatalogueDocument('time-scale.json').sha256)
  assert.equal(manifest.checksums['other.json'], 'historical')
})

test('severity comparison excludes seemingly larger estimates made using other populations', () => {
  const permian = extinctionEvents.find(event => event.id === 'end-permian-extinction')
  const comparison = measureKey(permian.measures[0])
  const rows = buildLedger(extinctionEvents, { sort: 'severity', comparison })
  assert.equal(rows[0].event.id, permian.id)
  assert.equal(rows.filter(row => row.rank).length, 7)
  assert.equal(rows.find(row => row.event.id === 'quaternary-megafauna-extinction').rank, undefined)
})
