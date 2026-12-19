import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig, type ProxyOptions } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { firstScreenGuard, orbcraftImports, orbcraftModules, splitModules, splitSource } from '@dajiaohuang/orbcraft/bundler'
import { applicationDataPlugin } from './scripts/application-data.mjs'
import { extinctionOutline } from './scripts/extinction-outline.mjs'
import { earlyStart } from './scripts/early-start.mjs'

import { hostedApplicationData } from './scripts/hosted-application-data.mjs'
import { APPLICATION_DATA_CACHE_PREFIX, BOOTSTRAP_CACHE, LAZY_ASSETS_CACHE, RUNTIME_CACHE_PREFIX, SHELL_UPDATE_CACHE, VERSIONED_CACHE_PREFIXES } from './src/config/cacheNames.ts'

type HostedRelease = { origin: string; datasetVersion: string; offlineCore: { url: string; revision: string }[] }

// Rolldown's runtime, which the bundler adds to a chunk and no module imports; firstScreenGuard() 0.15.6 takes it for a
// module only import() reaches (in the SQL worker's entry chunk).
const ROLLDOWN_RUNTIME = /^\0?rolldown[\\/]runtime\.js$/

// The chunk groups below (see codeSplitting) name Orbcraft's modules by the public subpaths of the entries that use
// them, not by the library's internal file names: orbcraftModules() reads the installed package's exports and the
// files each entry loads with it. d3-geo is matched whole or as the parts splitModules() makes of it (splitSource()
// gives a part's file).
const FIRST_SCREEN_DATA = orbcraftModules(['./data/cache', './data/concurrency', './data/persistent', './data/shards', './data/stream', './data/verified'])
const RENDER_WORKER = orbcraftModules(['./render/worker'])
// The map route's own group names what the route imports (the public names, which orbcraftModules() follows to the build
// files that define them) and leaves out those files' own imports: the closure of any public entry that reaches them is 8
// to 29 files, and grouping all of them moved the map route's gzip from 73.5 to 78.6-81.4 KiB (Orbcraft 0.37). orbcraftImports()
// reads those names from src/utils/mapProjection.ts at build time, so the list follows the file's imports.
const MAP_ROUTE_ORBCRAFT = orbcraftModules(orbcraftImports('src/utils/mapProjection.ts', { subpaths: ['.', './adapters'], dynamic: true }), { imports: false })
const RPC = /@dajiaohuang[\\/]orbcraft[\\/]dist[\\/]render[\\/]workerRpc\.js$/
const D3_GEO = /[\\/]d3-geo[\\/]dist[\\/]d3-geo\.mjs$/

// The development server has no deployment rewrites, so the requests that
// production forwards to the hosted data origin are proxied there instead.
// Paths that `public/` already serves locally stay local.
function hostedDataProxy(origin: string): Record<string, ProxyOptions> {
  const rewrites: { source: string; destination: string }[] = JSON.parse(readFileSync('vercel.json', 'utf8')).rewrites ?? []
  const application = new URL(JSON.parse(readFileSync('config/site.json', 'utf8')).applicationUrl).origin
  const proxy: Record<string, ProxyOptions> = {
    '/evo/application-data/': { target: application, changeOrigin: true },
    '/api/': { target: application, changeOrigin: true },
  }
  for (const { source, destination } of rewrites) {
    if (!source.startsWith('/evo/') || !destination.startsWith(origin + '/')) continue
    const prefix = source.split(':path*')[0]
    const remote = destination.slice(origin.length).split(':path*')[0]
    if (prefix.slice('/evo'.length) !== remote) continue
    if (existsSync('public' + (remote.endsWith('/') ? remote.slice(0, -1) : remote))) continue
    proxy[prefix] = { target: origin, changeOrigin: true, rewrite: path => path.slice('/evo'.length) }
  }
  return proxy
}

// public/cache-lifecycle.js is a plain service worker script and cannot import
// the shared cache names, so the build refuses to ship one that disagrees.
function checkCacheLifecycleScript() {
  const script = readFileSync('public/cache-lifecycle.js', 'utf8')
  const missing = [SHELL_UPDATE_CACHE, ...VERSIONED_CACHE_PREFIXES].filter(name => !script.includes(`'${name}'`))
  if (missing.length) throw new Error(`public/cache-lifecycle.js does not use the shared cache names: ${missing.join(', ')}`)
}

export default defineConfig(({ mode, command }) => {
  checkCacheLifecycleScript()
  const nativeBuild = mode === 'mobile'
  const hosted = mode === 'hosted'
  const localData = existsSync('data/manifest.json')
  if (nativeBuild && !localData) {
    throw new Error('Mobile builds bundle application data from data/, which is not in this checkout. Restore data/ locally, or build the hosted web application instead.')
  }
  // Application data is published separately. Without a local data/ directory
  // every mode reads it from the hosted origin, exactly as `--mode hosted` does.
  const hostedData = hosted || !localData
  const release: HostedRelease | null = hostedData ? JSON.parse(readFileSync('hosted-data.json', 'utf8')) : null
  const datasetVersion: string = release?.datasetVersion ?? JSON.parse(readFileSync('data/manifest.json', 'utf8')).datasetVersion
  if (release && !hosted) {
    console.warn(`[evo] data/ is absent: using hosted application data ${release.datasetVersion} from ${release.origin}${command === 'serve' ? ' (proxied by the development server)' : ''}.`)
  }

  return {
    define: {
      'import.meta.env.VITE_DATASET_VERSION': JSON.stringify(datasetVersion),
    },
    publicDir: nativeBuild || hosted ? false : 'public',
    plugins: [
      // d3-geo and d3-array split into modules, so the map's lazily loaded projections and guides carry the d3 only
      // they use instead of moving it into the chunks every map page loads (Orbcraft's docs/bundling.md).
      splitModules(),
      // Fails the build when a chunk index.html loads statically holds a module only import() reaches (a chunk group
      // that matches too much; Orbcraft's docs/bundling.md, "The first-screen guard").
      firstScreenGuard({ entries: /index\.html$/, allow: ROLLDOWN_RUNTIME }),
      hostedData ? hostedApplicationData(process.cwd()) : applicationDataPlugin(process.cwd()),
      extinctionOutline(),
      ...(hostedData ? [earlyStart()] : []),
      react(),
      VitePWA({
        disable: nativeBuild,
        registerType: 'autoUpdate',
        includeAssets: ['favicon.svg'],
        manifest: {
          id: '/evo/',
          name: 'Evo Atlas — Deep-Time Evidence Explorer',
          short_name: 'Evo Atlas',
          description: 'Explore deep-time evolution through linked fossil occurrences, reconstructed coordinates, geological intervals and evolutionary hypotheses.',
          theme_color: '#081115',
          background_color: '#081115',
          display: 'standalone',
          scope: '/evo/',
          start_url: '/evo/#/home',
          icons: [
            { src: 'favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
            { src: 'favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'maskable' },
          ],
        },
        workbox: {
          skipWaiting: true,
          clientsClaim: true,
          importScripts: ['cache-lifecycle.js'],
          maximumFileSizeToCacheInBytes: Number.MAX_SAFE_INTEGER,
          additionalManifestEntries: release?.offlineCore ?? [],
          globPatterns: ['**/*.{html,css,svg}', 'assets/index-*.js', 'assets/rolldown-runtime-*.js', 'assets/vendor~index~*.js', 'assets/workbox-window*.js', ...(hostedData ? [] : [`data/releases/${datasetVersion}/core/*.json.gz`])],
          navigateFallback: '/evo/index.html',
          navigateFallbackDenylist: [/^\/evo\/.+/],
          cleanupOutdatedCaches: true,
          runtimeCaching: [
            {
              urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/evo/application-data/'),
              handler: 'NetworkFirst',
              options: { cacheName: `${APPLICATION_DATA_CACHE_PREFIX}${datasetVersion}`, networkTimeoutSeconds: 4 },
            },
            {
              urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname === '/evo/data/current.json',
              handler: 'NetworkFirst',
              options: {
                cacheName: BOOTSTRAP_CACHE,
                networkTimeoutSeconds: 4,
                cacheableResponse: { statuses: [0, 200] },
              },
            },
            {
              urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/evo/assets/'),
              handler: 'CacheFirst',
              options: {
                cacheName: LAZY_ASSETS_CACHE,
                expiration: { maxEntries: 80, maxAgeSeconds: 60 * 60 * 24 * 30, purgeOnQuotaError: true },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
            {
              urlPattern: ({ url, sameOrigin }) => sameOrigin && /^\/evo\/data\/releases\/[^/]+\/(?:packages|package-search-index|occurrences|maps|catalogue|pbdb)\//.test(url.pathname),
              handler: 'CacheFirst',
              options: {
                cacheName: `${RUNTIME_CACHE_PREFIX}${datasetVersion}`,
                expiration: { maxEntries: 220, maxAgeSeconds: 60 * 60 * 24 * 30, purgeOnQuotaError: true },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
          ],
        },
      }),
    ],
    base: nativeBuild ? './' : '/evo/',
    resolve: {
      // The SQL worker runs DuckDB's in-thread build, which the package ships
      // but does not export for browsers.
      alias: [{ find: /^@duckdb\/duckdb-wasm\/browser-blocking$/, replacement: fileURLToPath(new URL('node_modules/@duckdb/duckdb-wasm/dist/duckdb-browser-blocking.mjs', import.meta.url)) }],
    },
    // Every worker is created with `type: 'module'`; DuckDB's in-thread build
    // splits into chunks, which only module workers can load.
    // The map workers load projections lazily too, so they split d3 the same way.
    worker: { format: 'es', plugins: () => [splitModules(), firstScreenGuard({ allow: ROLLDOWN_RUNTIME })] },
    server: {
      ...(release && command === 'serve' ? { proxy: hostedDataProxy(release.origin) } : {}),
      watch: {
        // Reader pages consume generated data. Watching the entire authoring
        // corpus and source archives creates hundreds of thousands of watchers.
        ignored: ['**/content/**', '**/data/sources/**', '**/data/reference-leads/**', '**/data/catalogue-of-life/**', '**/public/data/releases/**', '**/dist-mobile/**'],
      },
    },
    build: {
      ...(hostedData ? { target: 'esnext' } : {}),
      manifest: true,
      rolldownOptions: {
        output: {
          // Entry-aware names can include a virtual module's path separator
          // on Linux. Keep chunks flat for the static host and Workbox.
          chunkFileNames: ({ name }) => `assets/${name.replace(/[^\w.~-]+/g, '_')}-[hash].js`,
          codeSplitting: {
            groups: [
              // Orbcraft 0.14.2 ships one file per source module. The modules the first
              // screen reads (data loading, worker RPC, projection) stay in one chunk; the
              // rest is grouped by the entries that use it without merging small groups,
              // which otherwise put map and Capacitor modules into the ledger's chunks.
              // The entries are named, not matched by a data-* pattern, which also took the point writers (data-points.js,
              // loaded only with the CSV downloads) and would take the next data entry imported with import() (Orbcraft's
              // docs/bundling.md, "Chunk groups that match a file name").
              { name: 'vendor~index~orbcraft', test: id => FIRST_SCREEN_DATA.test(id) || RPC.test(id), priority: 3 },
              // The map's guides and its two lazily loaded projections load only after the map route
              // but share these modules with it; grouped by entries, the map route would take two
              // more requests before a phone's map paints (measured again with Orbcraft 0.15.3 and
              // splitModules(): 17 instead of 15). d3-geo's parts (matched by splitSource(), the
              // plugin's interface for its part ids) join the second group: otherwise its path code, which
              // the map and the lazy guides share, becomes a 16th request. The lazy chunks still keep
              // the d3 only they use outside d3-geo (d3-array, d3-geo-projection); the first-screen
              // budgets catch a module here that the first screen comes to need.
              { name: 'orbcraft~ExplorerWorkspace~PaleoMap~EvoTree', test: id => RENDER_WORKER.test(id), priority: 2.5 },
              { name: 'orbcraft~ExplorerWorkspace~PaleoMap', test: id => MAP_ROUTE_ORBCRAFT.test(id) || D3_GEO.test(splitSource(id) ?? id), priority: 2.5 },
              { name: 'orbcraft', test: /node_modules[\\/]@dajiaohuang[\\/]orbcraft[\\/]/, entriesAware: true, entriesAwareMergeThreshold: 1, priority: 2 },
              { name: 'vendor', test: /node_modules[\\/]/, entriesAware: true, entriesAwareMergeThreshold: 24 * 1024 },
              { name: 'i18n', test: /src[\\/]i18n[\\/]index\.tsx$/, entriesAware: true },
              // The first screen's geology module and lazily loaded content both read the
              // time scale; keep them in one first-screen chunk instead of two requests.
              { name: 'geology', test: /(src[\\/]services[\\/]geology\.ts|config[\\/]ics-time-scale\.json)$/ },
            ],
          },
        },
      },
    },
  }
})
