import { outlineContentPack } from '@dajiaohuang/orbcraft/content'

// The geological timeline marks every extinction and lists the events by
// category; it needs their names, kinds, times, phases and boundaries, not their
// claims, sources, measures, causes or summaries. `virtual:evo-extinction-outline`
// is the outline of the extinction and Earth-system event packs
// (outlineContentPack), built from the same content as /evo/packs/, so the map
// and timeline do not load the evidence the ledger shows.
const id = 'virtual:evo-extinction-outline'
const resolved = '\0' + id

export function extinctionOutline() {
  return {
    name: 'evo-extinction-outline',
    resolveId: source => source === id ? resolved : undefined,
    async load(module) {
      if (module !== resolved) return
      const { evoContentPacks } = await import('./content-packs.mjs')
      const { extinctionContextUnits, earthContextUnits } = await import('../config/extinction-content.mjs')
      const outline = pack => {
        const { events = [] } = outlineContentPack(pack, { summaries: false })
        return events
      }
      const value = {
        extinctionEvents: outline(evoContentPacks.find(pack => pack.id === 'extinctions')),
        earthEvents: outline(evoContentPacks.find(pack => pack.id === 'earth-events')),
        contextUnits: { ...extinctionContextUnits, ...earthContextUnits },
      }
      return `export default JSON.parse(${JSON.stringify(JSON.stringify(value))})`
    },
  }
}
