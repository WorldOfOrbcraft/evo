import details from '../../data/registry/taxon-profiles~details.json'
import { getTaxonProfile } from './catalogProfiles'

// Importing this module completes every taxon profile with its reading sections,
// sources, limits and related pages. Only taxon reading pages import it, so the
// map, tree and search start without that material.
for (const entry of details) {
  const profile = getTaxonProfile(entry.id)
  if (profile) Object.assign(profile, entry)
}

export const taxonProfileDetailsLoaded = true
