import { dirname, relative, resolve, sep } from 'node:path'

// Keep synchronous module consumers and lazy import boundaries intact while
// loading their scientific payloads from the separately published data site.
//
// Each document is read from /evo/application-data/ (the Neon-backed API).
// When that request fails — the database is asleep, over quota or unreachable —
// the page reads the identical static copy the build wrote to
// /evo/application-data-snapshot/ (scripts/application-data-snapshot.mjs).
export function hostedApplicationData(root) {
  const prefix = '\0evo-hosted-data:'
  const loader = prefix + 'loader.js'
  const directory = resolve(root, 'data')
  return {
    name: 'evo-hosted-application-data',
    enforce: 'pre',
    resolveId(source, importer) {
      if (source === loader) return loader
      if (!importer || !source.startsWith('.') || !/\.json(?:\?raw)?$/.test(source)) return
      const [path, query] = source.split('?')
      const file = resolve(dirname(importer), path)
      if (!file.startsWith(directory + sep)) return
      const key = relative(directory, file).split(sep).join('/')
      return prefix + (query ? 'text:' : 'json:') + (key === 'manifest.json' && !query ? 'manifest-summary.json' : key) + '.js'
    },
    load(id) {
      if (id === loader) {
        // Documents are stored as at most 4 MiB of gzip; the limit only stops a runaway body.
        return `import { fetchVerified } from '@dajiaohuang/orbcraft/data/verified'
const read = url => fetchVerified({ url }, { maximumBytes: 256 * 1024 * 1024, createError: failure => new Error(url + (failure.kind === 'http' ? ': HTTP ' + failure.status : ': response exceeds its size limit')) })
export async function loadApplicationDocument(path) {
  try {
    return await read('/evo/application-data/' + path)
  } catch (error) {
    try { return await read('/evo/application-data-snapshot/' + path) } catch { throw error }
  }
}`
      }
      if (!id.startsWith(prefix)) return
      const [format, path] = id.slice(prefix.length, -3).split(':')
      return `import { parseVerifiedJson } from '@dajiaohuang/orbcraft/data/verified'; import { loadApplicationDocument } from ${JSON.stringify(loader)}; const bytes = await loadApplicationDocument(${JSON.stringify(path)}); export default ${format === 'json' ? 'parseVerifiedJson(bytes)' : 'new TextDecoder().decode(bytes)'};`
    },
  }
}
