import { memoLast } from '@dajiaohuang/orbcraft/data/cache'
import { getTaxonProfile } from './catalogProfiles'
export { getTaxonProfile, hasPublishedRange, taxonProfiles } from './catalogProfiles'
import eventsData from '../../data/events.json'
import storiesData from '../../data/stories.json'
import referencesData from '../../data/references.json'
import placesData from '../../data/places.json'
import perissodactylCalibrationsData from '../../data/packages/mammalia/perissodactyla/phylogeny/calibrations.json'
import perissodactylHypothesisData from '../../data/packages/mammalia/perissodactyla/phylogeny/hypothesis.json'
import mediaData from '../../data/media.json'
import evidenceClaimsData from '../../data/evidence/claims.json'
import type {
  EvolutionEvent,
  EvolutionStory,
  ReferenceRecord,
  PlaceRecord,
  DivergenceEstimate,
  MediaAsset,
  EvidenceClaim,
} from '../types/catalog'
import type { TreeNode } from '../types/tree'
import { isPagesPreview, isPreviewEventAllowed, isPreviewStoryAllowed } from '../config/pagesPreview'

const evidenceClaimById = new Map((evidenceClaimsData as EvidenceClaim[]).map((claim) => [claim.id, claim]))
// events.json already holds the extinction settlements: the API, the snapshot and
// the local data plugin merge them (config/application-catalogue.mjs mergeExtinctionEvents).
const allEvolutionEvents = (eventsData as (Omit<EvolutionEvent, 'confidence' | 'referenceIds'>)[]).map((event) => {
  const eventClaims = event.claimIds.flatMap((claimId) => {
    const claim = evidenceClaimById.get(claimId)
    return claim ? [claim] : []
  })
  return {
    ...event,
    confidence: eventClaims[0]?.confidence ?? 'low',
    referenceIds: [...new Set(eventClaims.flatMap((claim) => claim.referenceLinks.map((link) => link.referenceId)))],
  }
}) as EvolutionEvent[]
export const evolutionEvents = isPagesPreview
  ? allEvolutionEvents.filter((event) => isPreviewEventAllowed(event.id))
  : allEvolutionEvents
const allEvolutionStories = (storiesData as EvolutionStory[]).filter((story) => story.evidenceStatus === 'available-with-limitations')
export const evolutionStories = isPagesPreview
  ? allEvolutionStories.filter((story) => isPreviewStoryAllowed(story.id))
  : allEvolutionStories
export const references = referencesData as ReferenceRecord[]
export const places = placesData as PlaceRecord[]
export const perissodactylCalibrations = perissodactylCalibrationsData.estimates as DivergenceEstimate[]
export const mediaAssets = mediaData as MediaAsset[]

// Lookup indexes are built on first use and kept for the session.
const eventById = memoLast(() => new Map(evolutionEvents.map((event) => [event.id, event])))
const storyById = memoLast(() => new Map(evolutionStories.map((story) => [story.id, story])))
const referenceById = memoLast(() => new Map(references.map((reference) => [reference.id, reference])))

export function getEvolutionEvent(id: string | null): EvolutionEvent | null {
  return id ? eventById().get(id) ?? null : null
}

export function getEvolutionStory(id: string | null): EvolutionStory | null {
  return id ? storyById().get(id) ?? null : null
}

export function getReferences(ids: string[]): ReferenceRecord[] {
  return ids.flatMap((id) => {
    const reference = referenceById().get(id)
    return reference ? [reference] : []
  })
}

export function getMediaForTaxon(taxonId: string): MediaAsset[] {
  return mediaAssets.filter((asset) => asset.taxonId === taxonId)
}

const phylogenyRoot = perissodactylHypothesisData.root as TreeNode
const phylogenyParent = memoLast(() => {
  const parents = new Map<string, string | null>()
  const index = (node: TreeNode, parentId: string | null = null): void => {
    parents.set(node.id, parentId)
    for (const child of node.children ?? []) index(child, node.id)
  }
  index(phylogenyRoot)
  return parents
})

function isAncestorOrSelf(ancestorId: string, nodeId: string): boolean {
  let cursor: string | null | undefined = nodeId
  while (cursor) {
    if (cursor === ancestorId) return true
    cursor = phylogenyParent().get(cursor)
  }
  return false
}

export function getCalibrationsForTaxon(profileId: string): DivergenceEstimate[] {
  const profile = getTaxonProfile(profileId)
  if (!profile?.treeNodeId || !phylogenyParent().has(profile.treeNodeId)) return []
  if (profileId === 'perissodactyla') return perissodactylCalibrations
  const treeNodeId = profile.treeNodeId
  return perissodactylCalibrations.filter((estimate) => (
    estimate.mappingStatus === 'mapped'
    && estimate.nodeId !== null
    && (isAncestorOrSelf(estimate.nodeId, treeNodeId)
      || isAncestorOrSelf(treeNodeId, estimate.nodeId))
  ))
}
