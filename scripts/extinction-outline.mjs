import { outlineContentPack, splitContentPack } from '@dajiaohuang/orbcraft/content'

// The geological timeline marks every extinction and lists the events by
// category; it needs their names, kinds, times, phases and boundaries, not their
// claims, sources, measures, causes or summaries. `virtual:evo-extinction-outline`
// is the outline of the extinction and Earth-system event packs
// (outlineContentPack), built from the same content as /evo/packs/, so the map
// and timeline do not load the evidence the ledger shows.
//
// The ledger's cards show every field of an event except its evidence: title,
// time, summary, phases, measures with their values, scopes, units and methods,
// causes with their claim counts, recovery, regions and participants.
// `virtual:evo-ledger` holds those events and the relations between them, and
// for every event a loader of its evidence: `virtual:evo-ledger-evidence/<id>`,
// the claims and sources of that event's chunk of its pack (splitContentPack,
// one chunk per event, claims and sources travelling with the event that cites
// them). The ledger shows its cards from the first module and an event's claims
// and sources once its chunk has arrived.
const outlineId = 'virtual:evo-extinction-outline'
const ledgerId = 'virtual:evo-ledger'
const evidencePrefix = 'virtual:evo-ledger-evidence/'
const json = value => `JSON.parse(${JSON.stringify(JSON.stringify(value))})`

async function content() {
  const { evoContentPacks } = await import('./content-packs.mjs')
  const { extinctionContextUnits, earthContextUnits } = await import('../config/extinction-content.mjs')
  const packs = ['extinctions', 'earth-events'].map(id => evoContentPacks.find(pack => pack.id === id))
  return { packs, contextUnits: { ...extinctionContextUnits, ...earthContextUnits } }
}

/** Claims and sources of every event's chunk, keyed by event id; fails when a chunk lacks a claim its event cites. */
export function ledgerEvidenceChunks(packs) {
  const byEvent = new Map()
  for (const pack of packs) {
    const chunks = splitContentPack(pack, {
      chunkOf: ({ kind, id }) => kind === 'event' ? id : kind === 'claim' || kind === 'source' ? null : undefined,
    })
    for (const event of pack.events) {
      const chunk = chunks.get(event.id)
      const have = new Set(chunk.claims.map(claim => claim.id))
      const cited = [...event.claims, ...[...(event.measures ?? []), ...(event.recovery ?? []), ...(event.phases ?? []).flatMap(phase => phase.measures ?? [])].map(measure => measure.claimId)]
      const missing = cited.filter(id => !have.has(id))
      if (missing.length) throw new Error(`ledger evidence chunk ${event.id} lacks ${missing.join(', ')}`)
      byEvent.set(event.id, { claims: chunk.claims, sources: chunk.sources ?? [] })
    }
  }
  return byEvent
}

export function extinctionOutline() {
  let evidence = null
  return {
    name: 'evo-extinction-outline',
    resolveId: source => source === outlineId || source === ledgerId || source.startsWith(evidencePrefix) ? '\0' + source : undefined,
    async load(module) {
      if (module === '\0' + outlineId) {
        const { packs: [extinctions, earth], contextUnits } = await content()
        const outline = pack => outlineContentPack(pack, { summaries: false }).events ?? []
        return `export default ${json({ extinctionEvents: outline(extinctions), earthEvents: outline(earth), contextUnits })}`
      }
      if (module === '\0' + ledgerId) {
        const { packs: [extinctions, earth] } = await content()
        const loaders = [...extinctions.events, ...earth.events]
          .map(event => `${JSON.stringify(event.id)}: () => import(${JSON.stringify(evidencePrefix + event.id)})`)
        return `export const extinctionEvents = ${json(extinctions.events)}
export const earthEvents = ${json(earth.events)}
export const relations = ${json([...(extinctions.relations ?? []), ...(earth.relations ?? [])])}
export const evidence = {${loaders.join(',\n')}}`
      }
      if (module.startsWith('\0' + evidencePrefix)) {
        evidence ??= ledgerEvidenceChunks((await content()).packs)
        const chunk = evidence.get(module.slice(1 + evidencePrefix.length))
        if (!chunk) throw new Error(`no ledger evidence for ${module}`)
        return `export default ${json(chunk)}`
      }
    },
  }
}
