import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { gzipSync } from 'node:zlib'
import { derivedDocuments } from './document-projections.mjs'

export function applicationManifest(source) {
  const summary = { ...source }
  delete summary.checksums
  return summary
}

export function encodeApplicationData(source) {
  return gzipSync(Buffer.from(JSON.stringify(source)), { level: 9 }).toString('base64')
}

export function applicationDataPlugin(root) {
  const normalize = value => {
    const path = value.replaceAll('\\', '/')
    return process.platform === 'win32' ? path.toLowerCase() : path
  }
  const manifestPath = resolve(root, 'data/manifest.json')
  const manifestId = '\0evo:application-manifest'
  const derivedPrefix = '\0evo:application-derived:'
  const compressedSources = new Map([
    ['references', 'data/references.json'],
    ['ontology', 'data/navigation/atlas-ontology.json'],
    ['profiles', 'data/registry/taxon-profiles.json'],
    ['events', 'data/events.json'],
    ['claims', 'data/evidence/claims.json'],
    ['entities', 'data/registry/entities/entities.json'],
  ].map(([name, path]) => [`\0evo:application-${name}`, resolve(root, path)]))
  return {
    name: 'evo-application-data',
    enforce: 'pre',
    resolveId(source, importer) {
      // Local documents are bundled; there is nothing to prefetch.
      if (source === 'virtual:evo-application-data') return '\0evo:application-prefetch'
      // Explicit raw imports retain the full source manifest for query exports.
      if (!importer || source.includes('?') || !source.endsWith('.json')) return
      const path = normalize(resolve(dirname(importer.split('?')[0]), source))
      if (path === normalize(manifestPath)) return manifestId
      for (const name of derivedDocuments.keys()) {
        if (path === normalize(resolve(root, 'data', name))) return derivedPrefix + name
      }
      for (const [id, sourcePath] of compressedSources) {
        if (path === normalize(sourcePath)) return id
      }
    },
    load(id) {
      if (id === '\0evo:application-prefetch') return 'export function prefetchApplicationDocuments() {}'
      if (id.startsWith(derivedPrefix)) {
        const derived = derivedDocuments.get(id.slice(derivedPrefix.length))
        const sources = derived.sources.map(source => resolve(root, 'data', source))
        for (const source of sources) this.addWatchFile(source)
        const encoded = encodeApplicationData(derived.project(...sources.map(source => JSON.parse(readFileSync(source, 'utf8')))))
        return `import { gunzipSync, strFromU8 } from 'fflate';
const bytes = Uint8Array.from(atob('${encoded}'), value => value.charCodeAt(0));
export default JSON.parse(strFromU8(gunzipSync(bytes)));`
      }
      if (id === manifestId) {
        this.addWatchFile(manifestPath)
        return `export default ${JSON.stringify(applicationManifest(JSON.parse(readFileSync(manifestPath, 'utf8'))))};`
      }
      const path = compressedSources.get(id)
      if (path) {
        this.addWatchFile(path)
        const encoded = encodeApplicationData(JSON.parse(readFileSync(path, 'utf8')))
        // Preserve every field, variant and relationship without carrying
        // source formatting and repeated metadata into application JavaScript.
        return `import { gunzipSync, strFromU8 } from 'fflate';
const bytes = Uint8Array.from(atob('${encoded}'), value => value.charCodeAt(0));
export default JSON.parse(strFromU8(gunzipSync(bytes)));`
      }
    },
  }
}
