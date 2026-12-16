import { lazyOnce } from '@dajiaohuang/orbcraft/data/concurrency'
import { fetchJson } from '@dajiaohuang/orbcraft/data/verified'

export interface WikipediaReadingManifest {
  formatVersion?: unknown
  entries?: Record<string, Record<string, { en?: unknown; zh?: unknown } | null> | undefined>
  relatedAtlas?: Record<string, unknown>
}

// Shared by every reading link; a failed or unavailable load is retried by the next caller.
// Bounded at 16 MiB (the manifest is about 130 KB) and ten seconds.
export const loadWikipediaReadingManifest = lazyOnce((): Promise<WikipediaReadingManifest> => fetchJson<WikipediaReadingManifest>(
  `${import.meta.env.BASE_URL}wikipedia-reading/manifest.json`,
  { maximumBytes: 16 * 1024 * 1024, timeoutMs: 10_000,
    createError: failure => new Error(failure.kind === 'status' ? `Wikipedia reading manifest unavailable (${failure.status})` : 'Wikipedia reading manifest is not valid JSON or exceeds its size limit') },
))

export type RevisionLink = { code: 'en' | 'zh'; url: string }

export function revisionLinks(entry: { en?: unknown; zh?: unknown } | null | undefined): RevisionLink[] {
  const links = new Map<string, RevisionLink>()
  for (const source of [entry?.en, entry?.zh]) {
    if (!source || typeof source !== 'object' || !('language' in source) || !('revision' in source)) continue
    const { language, revision } = source
    if ((language !== 'en' && language !== 'zh') || typeof revision !== 'string' || !/^[1-9]\d*$/.test(revision)) continue
    const url = 'https://' + language + '.wikipedia.org/w/index.php?oldid=' + revision
    links.set(url, { code: language, url })
  }
  return [...links.values()]
}
