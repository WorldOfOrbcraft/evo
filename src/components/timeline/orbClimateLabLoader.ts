// The only place that names the standalone bundle. Kept apart so everything
// else (and its tests) stays loadable before the bundle is built.
export const loadOrbClimateLabBundle = () => import('../../orbClimateLab.js')
