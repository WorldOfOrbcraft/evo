// Start the page's first requests from index.html, while the entry scripts are
// still downloading. Without it the application documents of the first screen
// (read with top-level await) are requested only once every entry script has
// arrived, one round trip after another, and the map's chunks and documents only
// once those documents have arrived and App has rendered.
//
// The inline script requests the documents the entry's chunks read, and on the
// map route (#/home, #/explore or no route) also preloads the chunks of the map
// (ExplorerWorkspace and PaleoMap) and requests the documents they read. The
// application-data loader (scripts/hosted-application-data.mjs) takes a started
// request from `window.__evoEarly` instead of sending its own, and sends its own
// when that request failed, so the snapshot fallback is unchanged.
const DOCUMENT_MODULE = /^\0evo-hosted-data:(?:json|text):(.+\.json)\.js$/
const MAP_ENTRIES = ['src/components/explorer/ExplorerWorkspace.tsx', 'src/components/map/PaleoMap.tsx']

export function earlyStart() {
  return {
    name: 'evo-early-start',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html, context) {
        const bundle = context.bundle
        if (!bundle) return html
        const chunks = Object.values(bundle).filter(item => item.type === 'chunk')
        const byFile = new Map(chunks.map(chunk => [chunk.fileName, chunk]))
        const closure = (files, seen = new Set()) => {
          for (const file of files) if (!seen.has(file) && byFile.has(file)) { seen.add(file); closure(byFile.get(file).imports, seen) }
          return seen
        }
        // A document module (scripts/hosted-application-data.mjs) reads its document when it is evaluated.
        const documentsOf = files => [...new Set([...files].flatMap(file => byFile.get(file).moduleIds
          .flatMap(id => id.match(DOCUMENT_MODULE)?.[1] ?? [])))].sort()
        const entry = context.chunk
        if (!entry) throw new Error('early-start: no entry chunk')
        const startup = closure([entry.fileName])
        const mapChunks = chunks.filter(chunk => MAP_ENTRIES.some(path => chunk.facadeModuleId?.replaceAll('\\', '/').endsWith('/' + path)))
        if (mapChunks.length !== MAP_ENTRIES.length) throw new Error('early-start: map chunks not found')
        const map = [...closure(mapChunks.map(chunk => chunk.fileName))].filter(file => !startup.has(file))
        const css = [...new Set(map.flatMap(file => [...(byFile.get(file).viteMetadata?.importedCss ?? [])]))]
        const plan = {
          first: documentsOf(startup),
          map: documentsOf(map).filter(path => !documentsOf(startup).includes(path)),
          scripts: map.map(file => '/evo/' + file),
          styles: css.map(file => '/evo/' + file),
        }
        const script = `(function(p){var e=window.__evoEarly={},r=location.hash.replace(/^#\\/?/,'').split(/[?/]/)[0];
function g(d){e[d]=fetch('/evo/application-data/'+d,{credentials:'same-origin'}).then(function(s){if(!s.ok)throw new Error(s.status);return s.arrayBuffer()});e[d].catch(function(){})}
p.first.forEach(g);if(r===''||r==='home'||r==='explore'){p.map.forEach(g);
function l(h,k,a){var n=document.createElement('link');n.rel=k;n.href=h;if(a)n.as=a;n.crossOrigin='';document.head.appendChild(n)}
p.scripts.forEach(function(h){l(h,'modulepreload')});p.styles.forEach(function(h){l(h,'preload','style')})}})(${JSON.stringify(plan)})`
        return html.replace('</title>', `</title>\n    <script>${script}</script>`)
      },
    },
  }
}
