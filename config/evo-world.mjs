import { coreProfile, deepTimeProfile, earthWorld, extendRegistry } from '@dajiaohuang/orbcraft/content'
import { icsScale } from './chrono-scale.mjs'

/** @type {import('@dajiaohuang/orbcraft/content').ContentProfile} */
const evoProfile = {
  id: 'evo-extinction-ledger',
  label: { en: 'Evo extinction ledger and Earth-system events', zh: 'Evo 灭绝结算与地球系统事件' },
  metrics: [
    { id: 'taxon-disappearance', label: { en: 'Taxon disappearance', zh: '类群消失' }, unit: '%' },
    { id: 'pulse-count', label: { en: 'Pulse count', zh: '脉冲数' }, unit: 'count' },
    { id: 'phase-gap', label: { en: 'Phase gap', zh: '阶段间隔' }, unit: 'kyr' },
    { id: 'recovery-time', label: { en: 'Recovery time', zh: '恢复时间' }, unit: 'kyr' },
    { id: 'volume', label: { en: 'Volume', zh: '体积' }, unit: 'km3' },
    { id: 'diameter', label: { en: 'Diameter', zh: '直径' }, unit: 'km' },
  ],
  relationTypes: [
    { id: 'coincides-with', label: { en: 'coincides with', zh: '时间上重合' } },
    { id: 'triggered', label: { en: 'proposed trigger of', zh: '被提出为诱因' }, inverse: { id: 'triggered-by', label: { en: 'proposed to be triggered by', zh: '被提出由其触发' } } },
    { id: 'followed', label: { en: 'followed', zh: '发生于其后' }, inverse: { id: 'followed-by', label: { en: 'followed by', zh: '其后发生' } } },
    { id: 'preceded', label: { en: 'preceded', zh: '发生于其前' }, inverse: { id: 'preceded-by', label: { en: 'preceded by', zh: '其前发生' } } },
  ],
  validators: [(pack, registry) => (pack.events ?? []).flatMap(event => {
    const groups = [
      ['measures', event.measures ?? []],
      ['recovery', event.recovery ?? []],
      ...(event.phases ?? []).map(phase => [`phases/${phase.id}/measures`, phase.measures ?? []]),
    ]
    return groups.flatMap(([group, measures]) => measures.flatMap(measure => {
      const path = `events/${event.id}/${group}/${measure.metric}`
      const definition = registry.metrics.get(measure.metric)
      if (!definition) return [{ path, message: `unknown metric ${measure.metric}` }]
      // Orbcraft validates the units of the top-level measures.
      if (group !== 'measures' && definition.unit !== measure.unit) {
        return [{ path, message: `unit ${measure.unit} differs from the registry unit ${definition.unit}` }]
      }
      return []
    }))
  })],
}

const earth = earthWorld({ id: 'evo', profiles: [coreProfile, deepTimeProfile], scales: [icsScale] })
export const evoWorld = { ...earth, registry: extendRegistry(earth.registry, evoProfile) }
