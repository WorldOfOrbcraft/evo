// Application documents derived from a stored one. The API (from the Neon row),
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

function profileDetails(profile) {
  const details = { id: profile.id }
  for (const field of DETAIL_FIELDS) if (profile[field] !== undefined) details[field] = profile[field]
  return details
}

// Events: the geological timeline lists every event by category and jumps to
// its age; it needs no evidence, uncertainty or reading fields.
const TIMELINE_FIELDS = ['id', 'title', 'titleZh', 'category', 'startAge', 'endAge']
const timelineEvent = event => Object.fromEntries(TIMELINE_FIELDS.filter(field => event[field] !== undefined).map(field => [field, event[field]]))

export const derivedDocuments = new Map([
  ['events~timeline.json', { source: 'events.json', project: events => events.map(timelineEvent) }],
  ['registry/taxon-profiles~core.json', { source: 'registry/taxon-profiles.json', project: profiles => profiles.map(profileCore) }],
  ['registry/taxon-profiles~details.json', { source: 'registry/taxon-profiles.json', project: profiles => profiles.map(profileDetails).filter(details => Object.keys(details).length > 1) }],
])

/** The stored document a path reads: itself, or the source of a derived document. */
export const storedDocumentPath = path => derivedDocuments.get(path)?.source ?? path
