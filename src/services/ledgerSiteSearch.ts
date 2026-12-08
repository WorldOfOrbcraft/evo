// Site search over the events of the extinction ledger (mass extinctions and
// Earth-system events), which the release's search index does not hold. The search
// box imports it with the ledger page's chunk once it has a query, so the catalogue is
// not part of the first screen; a result opens the event on the ledger (#/extinctions?id=…).
import { createScanSearch, formatTime } from '@dajiaohuang/orbcraft/content'
import { evoWorld } from '../../config/evo-world.mjs'
import { buildRouteHash } from '../utils/routing'
import { ledgerCatalogue } from './extinctions'
import type { SearchResult } from '../types'

// Names only (id and both titles), folded by lower case like the ledger's own search box.
const search = createScanSearch(
  ledgerCatalogue.map(event => ({ ref: event.ref, fields: { title: [event.title.en, event.title.zh ?? ''], id: event.id } })),
  { fold: text => text.toLowerCase() },
)

export function searchLedgerEvents(query: string, limit: number): SearchResult[] {
  return search.search(query, { limit }).map(({ index }) => {
    const event = ledgerCatalogue[index]
    const extinction = event.kind === 'extinction'
    return {
      id: event.id,
      kind: 'event',
      title: event.title.en,
      titleZh: event.title.zh,
      subtitle: `${extinction ? 'Extinction ledger' : 'Earth-system event'} · ${formatTime(event.time, evoWorld.time, { language: 'en' })}`,
      subtitleZh: `${extinction ? '灭绝结算看板' : '地球系统事件'} · ${formatTime(event.time, evoWorld.time, { language: 'zh' })}`,
      keywords: '',
      route: buildRouteHash('extinctions', { id: event.id }),
    }
  })
}
