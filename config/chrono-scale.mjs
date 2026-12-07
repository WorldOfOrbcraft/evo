import { fromMa } from '@dajiaohuang/orbcraft/content'
import timeScale from './ics-time-scale.json' with { type: 'json' }

export const scaleId = 'ics-2026-06'
export const icsSource = {
  id: scaleId,
  title: 'International Chronostratigraphic Chart 2026/06',
  url: timeScale.source.url,
  license: timeScale.source.license,
}

export const icsScale = {
  id: scaleId,
  version: timeScale.officialVersion,
  title: { en: 'International Chronostratigraphic Chart', zh: '国际年代地层表' },
  nature: 'chronostratigraphic',
  source: scaleId,
  units: timeScale.units.map(unit => {
    const { definitionType, uncertaintyMa, sourceLocator } = unit.baseBoundary
    const { older, younger } = fromMa(unit.eag, unit.lag)
    const kind = { GSSP: 'GSSP', GSSA: 'GSSA', unratified: 'provisional' }[definitionType] ?? 'chronometric'
    return {
      id: unit.oid,
      parent: unit.pid,
      rank: unit.itp,
      name: { en: unit.nam, zh: unit.namZh },
      older,
      younger,
      olderUncertainty: uncertaintyMa === null ? null : fromMa(uncertaintyMa).older,
      color: unit.col,
      abbreviation: unit.abr,
      boundary: { kind, ratified: kind === 'GSSP' || kind === 'GSSA', locator: sourceLocator },
    }
  }),
}
