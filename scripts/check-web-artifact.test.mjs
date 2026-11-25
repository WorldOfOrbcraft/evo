import { afterEach, expect, it, vi } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative, resolve, sep } from 'node:path'
import { checkWebArtifact } from './check-web-artifact.mjs'

const fixtures = new Set()
afterEach(() => {
  for (const dist of fixtures) {
    const child = relative(resolve(tmpdir()), resolve(dist))
    if (!child.startsWith('evo-web-artifact-') || child.includes(sep)) throw new Error('Unsafe artifact fixture cleanup target')
    rmSync(dist, { recursive: true, force: true })
  }
  fixtures.clear()
})

function artifactFixture() {
  const dist = mkdtempSync(join(tmpdir(), 'evo-web-artifact-'))
  fixtures.add(dist)
  const put = (path, content) => {
    const target = join(dist, path)
    mkdirSync(join(target, '..'), { recursive: true })
    writeFileSync(target, typeof content === 'object' && !Buffer.isBuffer(content) ? JSON.stringify(content) : content)
  }
  const manifest = {
    'index.html': { file: 'assets/index-test.js', isEntry: true, imports: ['shared'] },
    shared: { file: 'assets/shared.js' },
    'src/components/explorer/ExplorerWorkspace.tsx': { file: 'assets/explorer.js' },
    'src/components/search/GlobalSearch.tsx': { file: 'assets/search.js' },
    'src/components/map/PaleoMap.tsx': { file: 'assets/map.js' },
    'src/components/catalog/CatalogPages.tsx': { file: 'assets/catalog.js' },
    'src/components/workbench/WorkbenchPages.tsx': { file: 'assets/workbench.js' },
    'vendor~duckdb-browser': { file: 'assets/sql.js' },
  }
  for (const chunk of Object.values(manifest)) put(chunk.file, chunk.file)
  put('.vite/manifest.json', manifest)
  put('data/current.json', { edition: 'full-web', releaseBase: 'releases/test' })
  put('data/build-metrics.json', { buildDurationMs: 1 })
  put('data/releases/test/core/test.json', '{"fixture":true}')
  put('sw.js', "importScripts('cache-lifecycle.js')")
  put('cache-lifecycle.js', "// evo-runtime-data-\naddEventListener('activate', () => {})")
  return { dist, put }
}

function quietly(check) {
  const log = vi.spyOn(console, 'log').mockImplementation(() => {})
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  try { return check(error) } finally { log.mockRestore(); error.mockRestore() }
}

it('runs the consolidated scanner and writes all four task dependency metrics', () => {
  const { dist } = artifactFixture()
  quietly(() => expect(checkWebArtifact(dist)).toBe(true))
  const metrics = JSON.parse(readFileSync(join(dist, 'data/bundle-task-metrics.json')))
  expect(Object.keys(metrics.tasks)).toEqual(['startup', 'map', 'evidence', 'sql'])
  expect(metrics.tasks.startup.files).toContain('assets/shared.js')
})

it('retains the lazy fossil JavaScript precache guard', () => {
  const { dist, put } = artifactFixture()
  put('sw.js', "importScripts('cache-lifecycle.js'); // assets/permian-test.js")
  quietly((error) => {
    expect(checkWebArtifact(dist)).toBe(false)
    expect(error.mock.calls.flat().join('\n')).toContain('precaches lazy fossil chunks: permian')
  })
})

it('measures large artifacts and long builds while accepting valid content', () => {
  const { dist, put } = artifactFixture()
  put('assets/shared.js', Buffer.alloc(876 * 1024))
  put('data/build-metrics.json', { buildDurationMs: 600000 })
  quietly(() => expect(checkWebArtifact(dist)).toBe(true))
  const metrics = JSON.parse(readFileSync(join(dist, 'data/bundle-task-metrics.json')))
  expect(metrics.tasks.startup.bytes).toBeGreaterThan(876 * 1024)
})

it('requires service worker cache lifecycle cleanup', () => {
  const { dist, put } = artifactFixture()
  put('cache-lifecycle.js', '// missing activation cleanup')
  quietly((error) => {
    expect(checkWebArtifact(dist)).toBe(false)
    expect(error.mock.calls.flat().join('\n')).toContain('stale versioned runtime caches')
  })
})
