import { mergeExtinctionEvents } from '../config/application-catalogue.mjs'

// Application documents derived from stored ones. The API (from the Neon row),
// the static snapshot and the local-data plugin apply the same projection, so
// a derived document is identical wherever it is read.
//
// Taxon profiles: the map, tree and search need the identity, range and short
// texts of every profile; the long reading sections, their sources, limits and
// related pages are read only on a taxon reading page. The core keeps the
// reading introduction (map cards show it); the details carry the full sections.
const DETAIL_FIELDS = ['readerSections', 'readerSources', 'readerLimitations', 'readerRelatedPages']
const INTRODUCTION = 'reading-introduction'

function profileCore(profile) {
  const core = { ...profile }
  for (const field of DETAIL_FIELDS) delete core[field]
  const introduction = profile.readerSections?.filter(section => section.id === INTRODUCTION)
  if (introduction?.length) core.readerSections = introduction
  return core
}

// The map's navigator labels and searches tree nodes by a profile's Chinese
// name before anything else of the profile is needed: id → common name (zh).
const profileNames = profiles => Object.fromEntries(profiles.filter(profile => profile.commonNameZh).map(profile => [profile.id, profile.commonNameZh]))

function profileDetails(profile) {
  const details = { id: profile.id }
  for (const field of DETAIL_FIELDS) if (profile[field] !== undefined) details[field] = profile[field]
  return details
}

// Events: the geological timeline lists every event by category and jumps to
// its age; it needs no evidence, uncertainty or reading fields.
const TIMELINE_FIELDS = ['id', 'title', 'titleZh', 'category', 'startAge', 'endAge']
const timelineEvent = event => Object.fromEntries(TIMELINE_FIELDS.filter(field => event[field] !== undefined).map(field => [field, event[field]]))

// The events page shows the directory and an event's heading, time, places and
// branches first (the outline), and its observations, uncertainty, claims and
// sources once the evidence document has arrived. Outline and evidence together
// give back the event the full catalogue builds (src/services/catalog.ts), with
// the extinction settlements merged in as the catalogue does, each reduced to
// `settlement: true` (the ledger holds the settlement itself). referenceIds are
// left to the evidence document, which computes them from the event's claims.
const EVIDENCE_FIELDS = ['claimIds', 'evidenceItems', 'uncertaintyItems', 'readerSections', 'readerSources']
const outlineEvent = event => Object.fromEntries(Object.entries(event)
  .filter(([field]) => field !== 'referenceIds' && !EVIDENCE_FIELDS.includes(field))
  .map(([field, value]) => [field, field === 'settlement' ? true : value]))

function eventEvidence(events, claims, references, statementsZh, rationalesZh) {
  const claimById = new Map(claims.map(claim => [claim.id, claim]))
  const subjectClaims = claims.filter(claim => typeof claim.subjectId === 'string' && claim.subjectId.startsWith('event:'))
  const referenceIds = new Set()
  const records = {}
  for (const event of events) {
    const eventClaims = event.claimIds.flatMap(id => claimById.get(id) ?? [])
    const record = { confidence: eventClaims[0]?.confidence ?? 'low',
      referenceIds: [...new Set(eventClaims.flatMap(claim => claim.referenceLinks.map(link => link.referenceId)))] }
    for (const field of EVIDENCE_FIELDS) if (event[field] !== undefined) record[field] = event[field]
    for (const id of record.referenceIds) referenceIds.add(id)
    records[event.id] = record
  }
  for (const claim of subjectClaims) for (const link of claim.referenceLinks) referenceIds.add(link.referenceId)
  const statements = {}
  for (const claim of subjectClaims) if (statementsZh[claim.statement] !== undefined) statements[claim.statement] = statementsZh[claim.statement]
  return {
    events: records,
    claims: subjectClaims.map(claim => rationalesZh[claim.id] === undefined ? claim : { ...claim, confidenceRationaleZh: rationalesZh[claim.id] }),
    claimStatementsZh: statements,
    references: references.filter(reference => referenceIds.has(reference.id)),
  }
}

// A derived document reads one or more stored documents, in `sources` order.
export const derivedDocuments = new Map([
  ['events~timeline.json', { sources: ['events.json'], project: events => events.map(timelineEvent) }],
  ['events~outline.json', { sources: ['events.json'], project: events => mergeExtinctionEvents(events).map(outlineEvent) }],
  ['events~evidence.json', { sources: ['events.json', 'evidence/claims.json', 'references.json', 'evidence/claim-statements.zh.json', 'evidence/claim-rationales.zh.json'], project: eventEvidence }],
  ['registry/taxon-profiles~core.json', { sources: ['registry/taxon-profiles.json'], project: profiles => profiles.map(profileCore) }],
  ['registry/taxon-profiles~names.json', { sources: ['registry/taxon-profiles.json'], project: profileNames }],
  ['registry/taxon-profiles~details.json', { sources: ['registry/taxon-profiles.json'], project: profiles => profiles.map(profileDetails).filter(details => Object.keys(details).length > 1) }],
])

/** The stored documents a path reads: itself, or the sources of a derived document. */
export const storedDocumentPaths = path => derivedDocuments.get(path)?.sources ?? [path]
