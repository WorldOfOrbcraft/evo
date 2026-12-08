import { getTaxonProfile } from './catalogProfiles'

// Loading this document completes every taxon profile with its reading sections,
// sources, limits and related pages. Only the taxon reading page asks for it, so
// the map, tree, search and the other catalogue pages start without that material.
let loading: Promise<void> | null = null
export let taxonProfileDetailsLoaded = false

export function loadTaxonProfileDetails(): Promise<void> {
  loading ??= import('../../data/registry/taxon-profiles~details.json').then(({ default: details }) => {
    for (const entry of details) {
      const profile = getTaxonProfile(entry.id)
      if (profile) Object.assign(profile, entry)
    }
    taxonProfileDetailsLoaded = true
  }).catch(error => { loading = null; throw error })
  return loading
}
