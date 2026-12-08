import { createHash } from 'node:crypto'
import { gunzipSync, gzipSync } from 'node:zlib'
import timeScale from '../config/ics-time-scale.json' with { type: 'json' }
import { mergeExtinctionEvents, updateCatalogueManifest } from '../config/application-catalogue.mjs'

export const catalogueDocumentPaths = new Set(['time-scale.json', 'events.json', 'manifest.json', 'manifest-summary.json'])
export const isCatalogueManifest = path => path === 'manifest.json' || path === 'manifest-summary.json'
const encode = (value) => {
  const json = JSON.stringify(value)
  return { json, sha256: createHash('sha256').update(json).digest('hex'), body: gzipSync(json) }
}
const timeScaleDocument = encode(timeScale)
const documents = new Map()

export function projectCatalogueDocument(path, source, eventSource) {
  if (path === 'time-scale.json') return timeScaleDocument
  const key = source.sha256 + (isCatalogueManifest(path) ? ':' + eventSource.sha256 : '')
  const cached = documents.get(path)
  if (cached?.key === key) return cached.document
  // A Neon row carries base64 gzip; a static snapshot source carries the parsed value.
  const read = row => row.value ?? JSON.parse(gunzipSync(Buffer.from(row.body, 'base64')))
  let value = read(source)
  if (isCatalogueManifest(path)) {
    const events = projectCatalogueDocument('events.json', eventSource)
    value = updateCatalogueManifest(value, JSON.parse(events.json), {
      'data/events.json': events.sha256,
      'data/time-scale.json': timeScaleDocument.sha256,
    })
  } else {
    value = mergeExtinctionEvents(value)
  }
  const document = encode(value)
  documents.set(path, { key, document })
  return document
}
