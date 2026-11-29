import type { NodeReadingSection } from '../utils/nodeReading.mjs'
import type { NodeReadingSource } from '../components/reading/NodeReadingSections'

export interface AtlasSupplement {
  atlasId: string
  sections: NodeReadingSection[]
  sources: NodeReadingSource[]
}

type SupplementIndex = { schemaVersion: number; entries: Record<string, string> }

const root = () => `${import.meta.env.BASE_URL}node-supplements/zh/`
let indexRequest: Promise<SupplementIndex | null> | undefined

async function read(path: string): Promise<Response> {
  return fetch(root() + path, { signal: AbortSignal.timeout(8000) })
}

function loadIndex(): Promise<SupplementIndex | null> {
  indexRequest ??= read('manifest.json').then(async response => {
    if (response.status === 404) return null
    if (!response.ok) throw new Error('Cannot load the atlas supplement index')
    const index: SupplementIndex = await response.json()
    if (index.schemaVersion !== 1 || !index.entries || typeof index.entries !== 'object') {
      throw new Error('Invalid atlas supplement index')
    }
    return index
  }).catch(error => {
    indexRequest = undefined
    throw error
  })
  return indexRequest
}

export async function loadAtlasSupplement(atlasId: string): Promise<AtlasSupplement | null> {
  const index = await loadIndex()
  const path = index && Object.hasOwn(index.entries, atlasId) ? index.entries[atlasId] : undefined
  if (!path || !/^[a-f0-9]{64}\.json$/.test(path)) return null
  const response = await read(path)
  if (!response.ok) throw new Error('Cannot load the atlas supplement')
  const entry: AtlasSupplement = await response.json()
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
