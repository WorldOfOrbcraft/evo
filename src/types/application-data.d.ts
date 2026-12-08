// Types for the application payloads imported from `data/*.json`.
//
// The repository no longer carries `data/`. Hosted builds rewrite these imports
// into fetches from the published data origin (scripts/hosted-application-data.mjs,
// origin recorded in hosted-data.json), so TypeScript needs the shapes without
// the files. Each declaration below was derived structurally from the payload
// published under `/application-data/` for dataset 2026.09-2026.10-static-v5-rc156:
// array elements are merged, properties absent from some records are optional,
// and identifier-keyed objects are records. They describe what is published,
// not a schema contract; `data/manifest.json` is typed as the checksum-free
// summary that both the local and the hosted plugin supply.
//
// When a local `data/` directory exists TypeScript resolves the real files first
// and these patterns are not consulted.

declare module '*/data/manifest.json' {
  const value: {
    schemaVersion: number
    datasetVersion: string
    appVersion: string
    generatedAt: string
    records: Record<string, number>
    sources: {
      name: string
      role: string
      url: string
      mode: string
    }[]
    limitations: string[]
    scopeStatement: string
    includedMajorGroups: string[]
    excludedMajorGroups: string[]
    wholeLifeCoverageClaim: boolean
    nomenclaturalRegistry: {
      source: string
      checklistBankDatasetKey: number
      releaseDate: string
      acceptedSpecies: number
      resolvingNameUsages: number
      coverageBoundary: string
    }
  }
  export default value
}

declare module '*/data/events.json' {
  const value: {
    id: string
    title: string
    titleZh: string
    category: string
    startAge: number
    endAge: number
    regions: string[]
    clades: string[]
    summary: string
    summaryZh: string
    claimIds: string[]
    evidenceItems: {
      statement: string
      relation: string
      claimIds: string[]
      referenceLinks: {
        relation: string
        referenceId: string
        pages?: string
        figure?: string
        quoteLocator?: string
      }[]
    }[]
    uncertaintyItems: {
      statement: string
      relation: string
      claimIds: string[]
      referenceLinks: {
        relation: string
        referenceId: string
        pages?: string
        quoteLocator?: string
        figure?: string
      }[]
    }[]
    readerSections?: {
      title: {
        en: string
        zh: string
      }
      text: {
        en: string
        zh: string
      }
      id: string
      sourceIds: string[]
      topic?: string
    }[]
    readerSources?: {
      id: string
      referenceId: string
      title: {
        en: string
        zh: string
      }
      url: string
      doi?: string
      scope: {
        en: string
        zh: string
      }
      locator: string
      readingUrl?: string
      version?: string
    }[]
    referenceIds?: string[]
  }[]
  export default value
}

declare module '*/data/evidence/claim-rationales.zh.json' {
  const value: Record<string, string>
  export default value
}

declare module '*/data/evidence/claim-statements.zh.json' {
  const value: Record<string, string>
  export default value
}

declare module '*/data/evidence/claims.json' {
  const value: {
    id: string
    subjectId: string
    claimKind: string
    claimType: string
    statement: string
    confidence: string
    confidenceRationale: string
    referenceLinks: {
      referenceId: string
      relation: string
      figure?: string
      quoteLocator?: string
      pages?: string
    }[]
  }[]
  export default value
}

declare module '*/data/indexes/entity-occurrence-index.json' {
  const value: {
    schemaVersion: number
    generatedFrom: string
    sourceTotal: number
    samplingMethod: string
    nodes: Record<string, {
      entityId: string
      packageId: string
      entityKind: string
      externalTaxonId: null | string
      scientificNameNormalized: string
      externalResolutionStatus: string
      queryStatus: string
      descendantEntityIds: string[]
      descendantTaxonIds: string[]
      descendantScientificNames: string[]
      matchMethods: {
        exactExternalId: number
        acceptedName: number
        higherClassification: number
      }
      completeSnapshotAvailable: boolean
      completeSnapshotRows: null | number
      periods: string[]
      matchedTotal: number
    }>
  }
  export default value
}

declare module '*/data/media.json' {
  const value: {
    id: string
    taxonId: string
    title: string
    type: string
    sourceName: string
    sourceUrl: string
    creator: string
    license: string
    rightsStatus: string
    caption: string
    captionZh: string
    altText: string
    altTextZh: string
    subjectScope: string
    licenseNote: string
    titleZh?: string
    contentOrigin?: string
    interpretiveNotice?: string
    interpretiveNoticeZh?: string
    uncertainty?: string
    uncertaintyZh?: string
    evidenceReferenceIds?: string[]
    provenancePath?: string
    asset?: {
      path: string
      bytes: number
      sha256: string
      width: number
      height: number
      mediaType: string
    }
  }[]
  export default value
}

declare module '*/data/navigation/atlas-ontology.json' {
  interface Node {
    id: string
    name: string
    commonName: string
    commonNameZh: string
    rank: string
    taxonId: string
    firstAppearance: number
    lastAppearance: number
    extinct?: boolean
    entityKind: string
    contentLevel: string
    children: Node[]
    parentRelationshipKind?: string
    rangeEvidenceLevel?: string
    colUsageId?: string
    colDatasetId?: string
  }
  const value: Node
  export default value
}

declare module '*/data/packages/mammalia/perissodactyla/phylogeny/calibrations.json' {
  const value: {
    schemaVersion: number
    cladePackageId: string
    topologyHypothesisId: string
    scope: string
    model: string
    estimates: {
      id: string
      nodeId: null | string
      mappingStatus: string
      displayOnTree: boolean
      cladePackageId: string
      topologyHypothesisId: string
      compatibilityGroup: string
      nodeLabel: string
      medianMa: number
      youngerMa: null | number
      olderMa: null | number
      method: string
      referenceId: string
      locator: {
        figure: string
      }
      note: string
    }[]
  }
  export default value
}

declare module '*/data/packages/mammalia/perissodactyla/phylogeny/hypothesis.json' {
  interface Node {
    id: string
    name: string
    commonName: string
    rank: string
    taxonId?: string
    extinct: boolean
    children: Node[]
    rangeEvidenceLevel: string
    firstAppearance: number
    lastAppearance: number
  }
  const value: {
    schemaVersion: number
    id: string
    label: string
    scopeNodeId: string
    referenceIds: string[]
    note: string
    root: Node
  }
  export default value
}

declare module '*/data/pages-preview.json' {
  const value: {
    schemaVersion: number
    edition: string
    packageIds: string[]
    taxonIds: string[]
    storyIds: string[]
    // Keyed by story id.
    storyTaxonIds: Record<string, string[]>
    eventIds: string[]
  }
  export default value
}

declare module '*/data/period-map-metadata.json' {
  const value: {
    name: string
    keyContinentalConfig: string
    mapLayerStatus: string
    description: string
    descriptionZh: string
  }[]
  export default value
}

declare module '*/data/places.json' {
  const value: {
    code: string
    name: string
    nameZh: string
    occurrences: number
  }[]
  export default value
}

declare module '*/data/reading-guides.json' {
  const value: {
    id: string
    taxonId: string
    referenceIds: string[]
    title: {
      zh: string
      en: string
    }
    dek: {
      zh: string
      en: string
    }
    sections: {
      title: {
        zh: string
        en: string
      }
      text: {
        zh: string
        en: string
      }
    }[]
    term: {
      name: {
        zh: string
        en: string
      }
      meaning: {
        zh: string
        en: string
      }
    }
  }[]
  export default value
}

declare module '*/data/references.json' {
  const value: {
    id: string
    title: string
    authors: string | string[]
    publishedYear?: number
    type: string
    url?: string
    doi?: string
    publisher?: string
    pages?: string
    note?: string
    sourceRole: string
    fitnessFor?: string[]
    authorsComplete?: boolean
    authorsStatus?: string
    authorsVerbatim?: string
    version?: string
    datasetSnapshot?: string
    accessedAt?: string
    // Heterogeneous provenance records; no application code reads their fields.
    metadataVariants?: Record<string, unknown>[]
    // Heterogeneous provenance records; no application code reads their fields.
    importedMetadataVariants?: Record<string, unknown>[]
    publishedAt?: string
    license?: string
    metadataStatus?: string
    dateStatus?: string
    titleTranslations?: {
      zh: string
      en: string
    }
    journal?: string
    volume?: number | string
    issue?: number | string
    publishedPrintDateParts?: number[]
    metadataCorrection?: {
      date: string
      previousDoi: string
      correctedDoi: string
      retainedImportedMetadataVariant: number
      correctedImportedMetadataVariant: number
      reason: string
      metadataSource: string
      authorNameBoundary: string
      scientificBoundary: string
    }
    year?: number
    sourceVersion?: string
    publicationDatePrecision?: string
    publicationDateBasis?: string
    artifactSha256?: string
    importedCitationMetadata?: {
      citation: string
      title: string
      creator: string
      date: string
      source: string
      language: string
    }[]
    date?: string
    articleNumber?: string
    publishedOnline?: string
    authorNameBasis?: string
    licenseEvidenceUrl?: string
    publicationMonth?: number
    firstPublishedOnlineAt?: string
    rightsEvidenceUrl?: string
    rightsEvidenceLocator?: string
    readingLocator?: string
    readingUrl?: string
    rights?: string
    containerTitle?: string
    licenseVersion?: string
    licenseAppliesTo?: string
    rightsHolder?: string
    licenseUrl?: string
    attribution?: string
    licenseAssessment?: string
  }[]
  export default value
}

declare module '*/data/registry/entities/entities.json' {
  const value: {
    id: string
    entityKind: string
    contentLevel: string
    externalResolutionStatus: string
    packageId: string
    parentId: null | string
    parentRelationshipKind: null | string
    names: {
      scientific: string
      en: string
      zh: string
    }
    // Empty in every published record, so the element shape is unknown.
    synonyms: unknown[]
    rank: string
    definition: {
      en: string
      zh: string
    }
    compositionScope: {
      includesSelf: boolean
      descendantEntityIds: string[]
    }
    temporalRange: {
      olderMa: number
      youngerMa: number
      status: string
      basis: string
      evidenceLevel: string
      provisional: boolean
    }
    externalIds: {
      pbdb?: string
      col?: string
      colDataset?: string
    }
    referenceIds: string[]
    evidenceStatus: string
    limitations: string[]
    dataAvailability: {
      narrativeProfile: string
      ecology: string
      media: string
      topologyHypothesis: string
    }
    version: string
  }[]
  export default value
}

declare module '*/data/registry/package-registry.json' {
  const value: {
    schemaVersion: number
    version: string
    schemaStatus: string
    packageCount: number
    entityCount: number
    packages: {
      id: string
      canonicalPath: string
      runtimePath: string
      title: string
      titleZh: string
      wave: string
      rootEntityIds: string[]
      entityCount: number
    }[]
    entityToPackage: Record<string, string>
  }
  export default value
}

declare module '*/data/registry/taxon-profiles.json' {
  const value: {
    id: string
    treeNodeId: string
    pbdbTaxonId: null | string
    scientificName: string
    commonName: string
    commonNameZh: string
    rank: string
    parentName: string
    extinct: boolean
    geography: string[]
    overview: string
    ecology: {
      diet?: string
      habitat?: string
      locomotion?: string
      bodySize?: string
      guild?: string
      locomotionZh?: string
      habitatZh?: string
      bodySizeZh?: string
      dietZh?: string
      guildZh?: string
    }
    traits: string[]
    evidenceSummary: string
    readerSections?: {
      id: string
      title: {
        en: string
        zh: string
      }
      text: {
        en: string
        zh: string
      }
      sourceIds?: string[]
      confidence?: string
      topic?: string
      claimIds?: string[]
    }[]
    confidence: string
    referenceIds: string[]
    overviewZh?: string
    evidenceSummaryZh?: string
    firstAppearance: number
    lastAppearance: number
    rangeEvidenceLevel: string
    rangeProvisional: boolean
    readerSources?: {
      id: string
      title: string | {
        en: string
        zh: string
      }
      url: string
      scope: {
        en: string
        zh: string
      }
      referenceId?: string
      doi?: string
      locator?: string
      version?: string
      publishedAt?: string
      sourceFileSha256?: string
    }[]
    traitsZh?: string[]
    readerLimitations?: {
      en: string
      zh: string
    }
    traitsAssessmentStatus?: string
    regionalRanges?: {
      label: string
      region: string
      rangeKind: string
      olderMa: number
      youngerMa: number
      basis: string
      confidence: string
      evidenceLevel: string
      provisional: boolean
      referenceIds: string[]
    }[]
    readerRelatedPages?: {
      targetId: string
      label: {
        en: string
        zh: string
      }
      context: {
        en: string
        zh: string
      }
    }[]
  }[]
  export default value
}

declare module '*/data/stories.json' {
  const value: {
    id: string
    title: string
    titleZh: string
    dek: string
    theme: string
    durationMinutes: number
    featured: boolean
    steps: {
      id: string
      title: string
      titleZh: string
      text: string
      textZh: string
      age: number
      timeRange: number[]
      taxonIds: string[]
      view: string
      eventId?: string
      annotation?: string
      claimLinks: {
        claimId: string
        relation: string
      }[]
    }[]
    evidenceStatus: string
    dekZh?: string
    overviewZh?: string
    summaryZh?: string
  }[]
  export default value
}

declare module '*/data/time-scale.json' {
  const value: {
    schemaVersion: number
    version: string
    officialVersion: string
    source: {
      referenceId: string
      publisher: string
      url: string
      accessedAt: string
      machineReadableUrl: string
      license: string
    }
    boundaryPolicy: string
    earthAgeMa: number
    boundaries: {
      id: string
      officialVersion: string
      valueMa: number
      uncertaintyMa: null | number
      approximate: boolean
      definitionType: string
      sourceLocator: string
    }[]
    units: {
      oid: string
      nam: string
      namZh: string
      itp: string
      lag: number
      eag: number
      col: string
      pid: null | string
      abr: string
      sourceId?: string
      sourceParentId?: string
      eagUncertaintyMa?: null | number
      lagUncertaintyMa?: null | number
      eagApproximate?: boolean
      lagApproximate?: boolean
      ratifiedGssp?: boolean
      sourceNote?: string
    }[]
  }
  export default value
}

declare module '*/data/tree/evidence.json' {
  const value: {
    schemaVersion: number
    navigationModel: string
    default: {
      support: string
      groupingBasis: string
      rangeBasis: string
      conflicts: string
      references: string[]
    }
    // Keyed by tree node id.
    nodes: Record<string, {
      support: string
      groupingBasis: string
      conflicts: string
      references: string[]
    }>
  }
  export default value
}


// Derived from registry/taxon-profiles.json (scripts/document-projections.mjs):
// the core keeps every field except the long reading material (only the reading
// introduction section remains); the details carry that material by profile id.
declare module '*/data/registry/taxon-profiles~core.json' {
  const value: import('./catalog').TaxonProfile[]
  export default value
}

// Chinese common name of every profile by id, for the map's navigator.
declare module '*/data/registry/taxon-profiles~names.json' {
  const value: Record<string, string>
  export default value
}

declare module '*/data/registry/taxon-profiles~details.json' {
  const value: Pick<import('./catalog').TaxonProfile, 'id' | 'readerSections' | 'readerSources' | 'readerLimitations' | 'readerRelatedPages'>[]
  export default value
}

// Derived from events.json: the fields the geological timeline lists.
declare module '*/data/events~timeline.json' {
  const value: { id: string; title: string; titleZh: string; category: string; startAge: number; endAge: number }[]
  export default value
}

// Derived from events.json: every event without its evidence, uncertainty,
// claim ids and reading material (the events page's first view).
declare module '*/data/events~outline.json' {
  const value: { id: string; title: string; titleZh: string; category: string; startAge: number; endAge: number; regions: string[]; clades: string[]; summary: string; summaryZh: string; settlement?: true }[]
  export default value
}

// Derived from events.json, the claims, references and Chinese claim texts:
// what an event's evidence sections need, loaded when an event is opened.
declare module '*/data/events~evidence.json' {
  const value: {
    events: Record<string, Pick<import('./catalog').EvolutionEvent, 'confidence' | 'referenceIds' | 'claimIds' | 'evidenceItems' | 'uncertaintyItems' | 'readerSections' | 'readerSources'>>
    claims: import('./catalog').EvidenceClaim[]
    claimStatementsZh: Record<string, string>
    references: import('./catalog').ReferenceRecord[]
  }
  export default value
}

// Built by scripts/extinction-outline.mjs: outlines (outlineContentPack, no
// summaries) of the extinction and Earth-system event packs.
declare module 'virtual:evo-extinction-outline' {
  const value: {
    extinctionEvents: import('@dajiaohuang/orbcraft/content').ContentEvent[]
    earthEvents: import('@dajiaohuang/orbcraft/content').ContentEvent[]
    contextUnits: Record<string, string>
  }
  export default value
}

// Built by scripts/extinction-outline.mjs: the ledger's events and relations
// without their claims and sources, and a loader of each event's evidence.
declare module 'virtual:evo-ledger' {
  type Content = import('@dajiaohuang/orbcraft/content').ContentPack
  export const extinctionEvents: import('@dajiaohuang/orbcraft/content').ContentEvent[]
  export const earthEvents: import('@dajiaohuang/orbcraft/content').ContentEvent[]
  export const relations: import('@dajiaohuang/orbcraft/content').ContentRelation[]
  export const evidence: Record<string, () => Promise<{ default: { claims: Content['claims']; sources: Content['sources'] } }>>
}

// The application-data loader (scripts/hosted-application-data.mjs); a no-op
// when documents are bundled from a local data/ directory.
declare module 'virtual:evo-application-data' {
  export function prefetchApplicationDocuments(paths: readonly string[]): void
}
