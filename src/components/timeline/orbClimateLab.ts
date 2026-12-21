export const ORB_CLIMATE_SCENARIOS = ['earth', 'titan', 'airless', 'lava', 'huronian', 'cryogenian'] as const
export type OrbClimateScenario = (typeof ORB_CLIMATE_SCENARIOS)[number]

export interface OrbClimateLabOptions {
  scenario: OrbClimateScenario
  host: 'Evo'
}

declare global {
  interface Window {
    openOrbClimateLab?: (options: OrbClimateLabOptions) => unknown
  }
}

// Presets nearest the timeline age. They only pick a starting preset for an
// illustrative model; they do not assert the climate at that age.
const HADEAN_END_MA = 4000
const HURONIAN_RANGE_MA = [2400, 2100] as const
const CRYOGENIAN_RANGE_MA = [720, 635] as const

export function chooseOrbClimateScenario(ageMa: number): OrbClimateScenario {
  if (!Number.isFinite(ageMa)) return 'earth'
  if (ageMa >= HADEAN_END_MA) return 'lava'
  if (ageMa <= HURONIAN_RANGE_MA[0] && ageMa >= HURONIAN_RANGE_MA[1]) return 'huronian'
  if (ageMa <= CRYOGENIAN_RANGE_MA[0] && ageMa >= CRYOGENIAN_RANGE_MA[1]) return 'cryogenian'
  return 'earth'
}

export type OrbClimateBundleLoader = () => Promise<unknown>

export async function launchOrbClimateLab(
  scenario: OrbClimateScenario,
  load: OrbClimateBundleLoader = async () => (await import('./orbClimateLabLoader')).loadOrbClimateLabBundle(),
): Promise<void> {
  await load()
  const open = window.openOrbClimateLab
  if (typeof open !== 'function') throw new Error('window.openOrbClimateLab is not available')
  await open({ scenario, host: 'Evo' })
}
