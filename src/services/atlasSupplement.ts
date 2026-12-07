import { lazyOnce } from '@dajiaohuang/orbcraft/data/concurrency'
import { fetchJson, fetchVerifiedJson } from '@dajiaohuang/orbcraft/data/verified'
import type { NodeReadingSection } from '../utils/nodeReading.mjs'
import type { NodeReadingSource } from '../components/reading/NodeReadingSections'

export interface AtlasSupplement {
  atlasId: string
  sections: NodeReadingSection[]
  sources: NodeReadingSource[]
}

type SupplementIndex = { schemaVersion: number; entries: Record<string, string> }

const root = () => `${import.meta.env.BASE_URL}node-supplements/zh/`

// Supplement files are small reader documents; the limit only stops a runaway body.
const SUPPLEMENT_MAX_BYTES = 1024 * 1024

// Loaded once; a failed load is retried by the next call. A missing index means no supplements.
const loadIndex = lazyOnce((): Promise<SupplementIndex | null> => fetchJson<SupplementIndex>(root() + 'manifest.json', {
  maximumBytes: SUPPLEMENT_MAX_BYTES, timeoutMs: 8000,
  validate: (value) => {
    const index = value as Partial<SupplementIndex>
    if (index.schemaVersion !== 1 || !index.entries || typeof index.entries !== 'object') throw new Error('Invalid atlas supplement index')
  },
  createError: (failure) => Object.assign(new Error(failure.kind === 'invalid' ? 'Invalid atlas supplement index' : 'Cannot load the atlas supplement index'),
    { missing: failure.kind === 'status' && failure.status === 404 }),
}).catch((error: unknown) => { if ((error as { missing?: boolean }).missing) return null; throw error }))

export async function loadAtlasSupplement(atlasId: string): Promise<AtlasSupplement | null> {
  const index = await loadIndex()
  const path = index && Object.hasOwn(index.entries, atlasId) ? index.entries[atlasId] : undefined
  if (!path || !/^[a-f0-9]{64}\.json$/.test(path)) return null
  // Entries are content addressed: the file name is the SHA-256 of the body.
  const entry = await fetchVerifiedJson<AtlasSupplement>({ url: root() + path, sha256: path.slice(0, 64) }, {
    maximumBytes: SUPPLEMENT_MAX_BYTES, timeoutMs: 8000, createError: () => new Error('Cannot load the atlas supplement'),
  })
  if (entry.atlasId !== atlasId || !Array.isArray(entry.sections) || !Array.isArray(entry.sources)) {
    throw new Error('Atlas supplement identity mismatch')
  }
  const safeSources = entry.sources.every(source => {
    try {
      return Boolean(source.id && source.title && source.url && new URL(source.url).protocol === 'https:')
    } catch {
      return false
    }
  })
  const sourceIds = new Set(entry.sources.map(source => source.id))
  if (!safeSources || sourceIds.size !== entry.sources.length || !entry.sections.length || !entry.sections.every(section =>
    section.id && section.title?.zh?.trim() && section.text?.zh?.trim()
    && section.sourceIds?.length && section.sourceIds.every(id => sourceIds.has(id))
  )) throw new Error('Unbound atlas supplement reading source')
  return entry
}
