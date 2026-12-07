import { dirname, relative, resolve, sep } from 'node:path'

// Keep synchronous module consumers and lazy import boundaries intact while
// loading their scientific payloads from the separately published data site.
export function hostedApplicationData(root) {
  const prefix = '\0evo-hosted-data:'
  const directory = resolve(root, 'data')
  return {
    name: 'evo-hosted-application-data',
    enforce: 'pre',
    resolveId(source, importer) {
      if (!importer || !source.startsWith('.') || !/\.json(?:\?raw)?$/.test(source)) return
      const [path, query] = source.split('?')
      const file = resolve(dirname(importer), path)
      if (!file.startsWith(directory + sep)) return
      const key = relative(directory, file).split(sep).join('/')
      return prefix + (query ? 'text:' : 'json:') + (key === 'manifest.json' && !query ? 'manifest-summary.json' : key) + '.js'
    },
    load(id) {
      if (!id.startsWith(prefix)) return
      const [format, path] = id.slice(prefix.length, -3).split(':')
      const url = JSON.stringify('/evo/application-data/' + path)
      // Documents are stored as at most 4 MiB of gzip; the limit only stops a runaway body.
      const read = `await fetchVerified({ url: ${url} }, { maximumBytes: 256 * 1024 * 1024, createError: failure => new Error(${url} + (failure.kind === 'http' ? ': HTTP ' + failure.status : ': response exceeds its size limit')) })`
      return `import { fetchVerified, parseVerifiedJson } from '@dajiaohuang/orbcraft/data/verified'; const bytes = ${read}; export default ${format === 'json' ? 'parseVerifiedJson(bytes)' : 'new TextDecoder().decode(bytes)'};`
    },
  }
}
