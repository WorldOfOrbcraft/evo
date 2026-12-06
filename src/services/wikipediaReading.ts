import { lazyOnce } from '@dajiaohuang/orbcraft/data/concurrency'

export interface WikipediaReadingManifest {
  formatVersion?: unknown
  entries?: Record<string, Record<string, { en?: unknown; zh?: unknown } | null> | undefined>
  relatedAtlas?: Record<string, unknown>
}

// Shared by every reading link; a failed or unavailable load is retried by the next caller.
export const loadWikipediaReadingManifest = lazyOnce(async (): Promise<WikipediaReadingManifest> => {
  const response = await fetch(`${import.meta.env.BASE_URL}wikipedia-reading/manifest.json`, { signal: AbortSignal.timeout(10000) })
  if (!response.ok) throw new Error(`Wikipedia reading manifest unavailable (${response.status})`)
  return response.json()
})
