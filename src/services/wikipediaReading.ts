import { lazyOnce } from '@dajiaohuang/orbcraft/data/concurrency'
import { fetchVerifiedJson } from '@dajiaohuang/orbcraft/data/verified'

export interface WikipediaReadingManifest {
  formatVersion?: unknown
  entries?: Record<string, Record<string, { en?: unknown; zh?: unknown } | null> | undefined>
  relatedAtlas?: Record<string, unknown>
}

// Shared by every reading link; a failed or unavailable load is retried by the next caller.
// Bounded at 16 MiB (the manifest is about 130 KB) and ten seconds.
export const loadWikipediaReadingManifest = lazyOnce((): Promise<WikipediaReadingManifest> => fetchVerifiedJson<WikipediaReadingManifest>(
  { url: `${import.meta.env.BASE_URL}wikipedia-reading/manifest.json` },
  { maximumBytes: 16 * 1024 * 1024, timeoutMs: 10_000,
    createError: failure => new Error(failure.kind === 'http' ? `Wikipedia reading manifest unavailable (${failure.status})` : 'Wikipedia reading manifest exceeds its size limit') },
))
