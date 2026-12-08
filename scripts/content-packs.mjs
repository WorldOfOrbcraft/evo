import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { CONTENT_PACK_FORMAT, contentPackDigest, parseRef, serializeContentPack, validateContentPack, worldPackFields } from '@dajiaohuang/orbcraft/content'
import timeScale from '../config/ics-time-scale.json' with { type: 'json' }
import { icsScale, icsSource, scaleId } from '../config/chrono-scale.mjs'
import { earthClaims, earthContextUnits, earthEvents, earthRelations, earthSources, extinctionClaims, extinctionContextUnits, extinctionEvents, extinctionRelations, extinctionSources } from '../config/extinction-content.mjs'
import { evoWorld } from '../config/evo-world.mjs'

const metadata = {
  format: CONTENT_PACK_FORMAT,
  producer: 'evo',
  generatedAt: '2026-12-07T00:00:00.000Z',
  license: 'https://creativecommons.org/licenses/by/4.0/',
  ...worldPackFields(evoWorld),
  scales: evoWorld.scales,
}
export const evoContentPacks = [
  { ...metadata, id: scaleId, version: '2026-06.2', title: icsScale.title, sources: [icsSource], claims: [] },
  { ...metadata, id: 'extinctions', version: '2026-12-08.1',
    title: { en: 'Extinction ledger', zh: '灭绝结算' },
    sources: extinctionSources, claims: extinctionClaims, events: extinctionEvents, relations: extinctionRelations },
  { ...metadata, id: 'earth-events', version: '2026-12-08.2',
    title: { en: 'Earth-system events', zh: '地球系统事件' },
    sources: earthSources, claims: earthClaims, events: earthEvents, relations: earthRelations },
]

export function validateEvoContent() {
  const failures = evoContentPacks.flatMap(pack => validateContentPack(pack, { world: evoWorld }).map(({ path, message }) => `${pack.id}/${path}: ${message}`))
  const units = new Map(timeScale.units.map(unit => [unit.oid, unit]))
  const claims = new Map([...extinctionClaims, ...earthClaims].map(claim => [claim.id, claim]))
  const sources = new Map([...extinctionSources, ...earthSources].map(source => [source.id, source]))
  const contextUnits = { ...extinctionContextUnits, ...earthContextUnits }
  const eventIds = new Set([...extinctionEvents, ...earthEvents].map(event => event.id))
  for (const relation of [...extinctionRelations, ...earthRelations]) {
    if (![relation.from, relation.to].every(ref => eventIds.has(parseRef(ref)?.id)) || !relation.claims.every(id => claims.has(id))) failures.push(`${relation.id}: unresolved event or claim`)
  }
  for (const unit of units.values()) {
    const boundary = unit.baseBoundary
    if (!unit.namZh || !boundary?.sourceLocator || !boundary.sourceUrl || boundary.valueMa !== unit.eag) {
      failures.push(`${unit.oid}: missing Chinese label or sourced base boundary`)
    }
    if (boundary?.uncertaintyMa !== null && !(boundary?.uncertaintyMa >= 0)) failures.push(`${unit.oid}: invalid base uncertainty`)
  }
  const verifyLinks = (links, owner) => {
    for (const link of links) {
      const source = sources.get(link.sourceId)
      if (!(source?.doi || source?.url) || !(link.pages || link.table || link.figure || link.quote)) {
        failures.push(`${owner}: source ${link.sourceId} needs a stable citation and locator`)
      }
    }
  }
  for (const claim of claims.values()) verifyLinks(claim.links, claim.id)
  for (const event of [...extinctionEvents, ...earthEvents]) {
    const { id, ref, title, boundary, phases = [], measures = [], recovery = [], participants = [], causes = [] } = event
    if (!title.zh || parseRef(ref)?.id !== id || !units.has(contextUnits[id])) failures.push(`${id}: invalid event identity, title or time context`)
    if (boundary && (boundary.scale !== scaleId || !units.has(boundary.unitId))) failures.push(`${id}: unresolved boundary`)
    if (new Set(phases.map(phase => phase.id)).size !== phases.length || phases.some(phase => !phase.label.zh)) failures.push(`${id}: invalid phase identity or label`)
    if (!event.claims.length || event.claims.some(claimId => claims.get(claimId)?.subject !== event.ref || !claims.get(claimId)?.statement.zh)) {
      failures.push(`${id}: claim belongs to another event or lacks a translation`)
    }
    for (const item of [...measures, ...recovery, ...phases.flatMap(phase => phase.measures ?? [])]) {
      const values = [item.low, item.value, item.high].filter(value => value !== undefined)
      if (!item.scope.zh || !item.method || claims.get(item.claimId)?.nature !== 'scientific'
        || !event.claims.includes(item.claimId) || values.some((value, index) => !Number.isFinite(value)
          || value < 0 || (index > 0 && value < values[index - 1]) || (item.unit === '%' && value > 100))) {
        failures.push(`${id}/${item.metric}: invalid values, scientific claim, method or bilingual scope`)
      }
    }
    for (const cause of causes) {
      if (!cause.label.zh || !cause.claims.length) failures.push(`${id}/${cause.id}: missing hypothesis label or evidence`)
      verifyLinks(cause.claims, `${id}/${cause.id}`)
    }
    for (const participant of participants) {
      const identity = parseRef(participant.ref)
      if (identity?.producer !== 'evo' || identity.type !== 'pbdb' || !/^[1-9]\d*$/.test(identity.id) || !participant.label?.zh) {
        failures.push(`${id}: unresolved participant ${participant.ref}`)
      }
    }
  }
  return failures
}

export async function writeEvoContentPacks(output) {
  const failures = validateEvoContent()
  if (failures.length) throw new Error(failures.join('\n'))
  await mkdir(output, { recursive: true })
  return Promise.all(evoContentPacks.map(async pack => {
    const digest = await contentPackDigest(pack)
    await writeFile(join(output, `${pack.id}.json`), serializeContentPack(pack))
    console.log(`Content pack ${pack.id}@${pack.version} · SHA-256 ${digest}`)
    return { id: pack.id, version: pack.version, url: `/evo/packs/${pack.id}.json`, sha256: digest }
  }))
}
