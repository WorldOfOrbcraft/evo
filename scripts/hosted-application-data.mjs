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
      return `const response = await fetch(${url}); if (!response.ok) throw new Error(${url} + ': HTTP ' + response.status); export default await response.${format}();`
    },
  }
}
