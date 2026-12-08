import names from '../../data/registry/taxon-profiles~names.json'

// Chinese common names of the taxon profiles (a few KiB), which the map's
// navigator shows before the profiles themselves (./catalogProfiles) are read.
export const taxonNameZh = (id: string): string | undefined => names[id]
