import { memoLast } from '@dajiaohuang/orbcraft/data/cache'
import profilesData from '../../data/registry/taxon-profiles~core.json'
import type { TaxonProfile } from '../types/catalog'
import { isPagesPreview, isPreviewTaxonAllowed } from '../config/pagesPreview'

// Profile lookup does not initialise event claims, stories, references or phylogeny.
// The long reading material arrives with ./taxonProfileDetails, which reading pages import.
const allTaxonProfiles = profilesData as TaxonProfile[]
export const taxonProfiles = isPagesPreview ? allTaxonProfiles.filter((profile) => isPreviewTaxonAllowed(profile.id)) : allTaxonProfiles
const taxonById = memoLast(() => new Map(taxonProfiles.map((profile) => [profile.id, profile])))
export function getTaxonProfile(id: string | null): TaxonProfile | null {
  return id ? taxonById().get(id) ?? null : null
}
export function hasPublishedRange(profile: TaxonProfile): boolean {
  return profile.rangeEvidenceLevel !== 'withheld-no-range-evidence'
}
