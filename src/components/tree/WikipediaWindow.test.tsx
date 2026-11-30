import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { WikipediaWindow } from './WikipediaWindow'
import { loadCatalogueWikipedia, loadWikipediaMapping } from '../../services/wikipedia'

vi.mock('../../i18n', () => ({ useI18n: () => ({ language: 'zh' }) }))
vi.mock('../../services/wikipedia', () => ({ loadWikipediaMapping: vi.fn(), loadCatalogueWikipedia: vi.fn() }))
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) { this.setAttribute('open', '') })
  HTMLDialogElement.prototype.close = vi.fn()
  vi.mocked(loadWikipediaMapping).mockResolvedValue({ entries: {} })
  vi.mocked(loadCatalogueWikipedia).mockResolvedValue(null)
})
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers() })

it('opens an existing link without requesting a summary', async () => {
  vi.mocked(loadWikipediaMapping).mockResolvedValue({ entries: { 'Homo sapiens': { status: 'matched', title: 'Human', url: 'https://en.wikipedia.org/wiki/Human' } } })
  const close = vi.fn()
  render(<WikipediaWindow name="Homo sapiens" onClose={close} />)
  expect(await screen.findByText(/已找到 Wikipedia 条目/)).toBeTruthy()
  expect(screen.getByRole('link', { name: /打开完整/ }).getAttribute('href')).toBe('https://en.wikipedia.org/wiki/Human')
  expect(loadWikipediaMapping).toHaveBeenCalledOnce()
  fireEvent.click(screen.getByRole('button'))
  expect(close).toHaveBeenCalledOnce()
})

it.each(['matched', 'abstract-pending'])('opens a catalogue link for %s without requesting a summary', async status => {
  vi.mocked(loadCatalogueWikipedia).mockResolvedValue({ status, url: 'https://en.wikipedia.org/wiki/Human' })
  render(<WikipediaWindow name="Homo sapiens" catalogueId="COL1" onClose={vi.fn()} />)
  const link = await screen.findByRole('link', { name: /打开完整/ })
  expect(link.getAttribute('href')).toBe('https://en.wikipedia.org/wiki/Human')
  expect(link.getAttribute('target')).toBe('_blank')
  expect(link.getAttribute('rel')).toContain('noopener')
  expect(loadCatalogueWikipedia).toHaveBeenCalledWith('COL1')
  expect(loadWikipediaMapping).not.toHaveBeenCalled()
  expect(screen.getByText('COL:COL1')).toBeTruthy()
})

it('offers search when an identity has not been confirmed', async () => {
  render(<WikipediaWindow name="Unknown taxon" onClose={vi.fn()} />)
  expect(await screen.findByText(/链接尚未确认/)).toBeTruthy()
  expect(screen.getByRole('link').getAttribute('href')).toContain('search=Unknown%20taxon')
})

it('labels scope-reviewed Atlas sources as related and links to their fixed revisions', async () => {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => url.includes('wikipedia-reading/')
    ? new Response(JSON.stringify({
      formatVersion: 1,
      entries: { atlas: {} },
      relatedAtlas: {
        'txn:270558': [
          { language: 'en', title: 'Lonchodectidae', revisionId: 1383843373 },
          { language: 'zh', title: '枪嘴翼龙科', revisionId: 92097628 },
        ],
      },
    }))
    : new Response('', { status: 503 })))
  vi.mocked(loadWikipediaMapping).mockResolvedValue({
    entries: { Lonchodraconidae: { status: 'matched', title: 'Lonchodectidae', url: 'https://en.wikipedia.org/wiki/Lonchodectidae' } },
  })

  render(<WikipediaWindow name="Lonchodraconidae" atlasId="txn:270558" onClose={vi.fn()} />)

  expect(await screen.findByRole('heading', { name: '相关维基资料' })).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Lonchodectidae' }).getAttribute('href')).toContain('oldid=1383843373')
  expect(screen.getByRole('link', { name: '枪嘴翼龙科' }).getAttribute('href')).toContain('oldid=92097628')
  expect(screen.queryByText('已确认链接')).toBeNull()
  expect(screen.queryByRole('link', { name: '中文全文' })).toBeNull()
})

it.each([
  ['ambiguous', '有多个可能的分类匹配'],
  ['unresolved', '本次核对未找到可确认'],
  ['pending', '链接尚未确认'],
])('displays catalogue status %s without treating it as a confirmed link', async (status, message) => {
  vi.mocked(loadCatalogueWikipedia).mockResolvedValue({ status })
  render(<WikipediaWindow name="Unknown taxon" catalogueId="COL1" onClose={vi.fn()} />)
  expect(await screen.findByText(new RegExp(message))).toBeTruthy()
  expect(screen.queryByRole('link', { name: /打开完整/ })).toBeNull()
  expect(screen.getByRole('link', { name: /在 Wikipedia 搜索/ }).getAttribute('href')).toContain('search=Unknown%20taxon')
})

it('shows a Chinese supplement by Atlas ID while retaining the Wikipedia link', async () => {
  const path = `${'a'.repeat(64)}.json`
  const fetchSupplement = vi.fn((url: string) => Promise.resolve(url.includes('wikipedia-reading/')
    ? new Response('', { status: 404 })
    : url.endsWith('manifest.json') ? new Response(JSON.stringify({ schemaVersion: 1, entries: { tiktaalik: path } }))
    : new Response(JSON.stringify({
      atlasId: 'tiktaalik',
      sections: [{ id: 'pelvic-fin', title: { zh: '发达的骨盆带与腹鳍' }, text: { zh: '标本保存了部分腹鳍。' }, sourceIds: ['original'] }],
      sources: [{ id: 'original', title: 'Pelvic girdle and fin of Tiktaalik roseae', url: 'https://pubmed.ncbi.nlm.nih.gov/24449831/' }],
    }))))
  vi.stubGlobal('fetch', fetchSupplement)
  vi.mocked(loadWikipediaMapping).mockResolvedValue({ entries: { Tiktaalik: { status: 'matched', title: 'Tiktaalik', url: 'https://en.wikipedia.org/wiki/Tiktaalik' } } })

  render(<WikipediaWindow name="Tiktaalik" atlasId="tiktaalik" onClose={vi.fn()} />)

  expect(await screen.findByRole('heading', { name: '发达的骨盆带与腹鳍' })).toBeTruthy()
  expect(screen.getByRole('link', { name: /打开完整/ }).getAttribute('href')).toBe('https://en.wikipedia.org/wiki/Tiktaalik')
  fireEvent.click(screen.getByText('本段的来源与材料'))
  expect(screen.getByRole('link', { name: /Pelvic girdle/ }).getAttribute('href')).toBe('https://pubmed.ncbi.nlm.nih.gov/24449831/')
})

it('offers an external lookup when the local link cannot be loaded', async () => {
  vi.mocked(loadWikipediaMapping).mockRejectedValue(new Error('offline'))
  render(<WikipediaWindow name="Homo sapiens" onClose={vi.fn()} />)
  expect(await screen.findByRole('alert')).toBeTruthy()
  expect(screen.getByRole('link').getAttribute('href')).toContain('search=')
})

it('labels same-name candidates and links directly to them', async () => {
  vi.mocked(loadCatalogueWikipedia).mockResolvedValue({ status: 'candidate', options: [{ item: 'https://www.wikidata.org/entity/Q1', parentNames: ['Hominidae'], url: 'https://en.wikipedia.org/wiki/Pan_(genus)' }] })
  render(<WikipediaWindow name="Pan" catalogueId="COL1" onClose={vi.fn()} />)
  expect(await screen.findByText(/身份尚未确认/)).toBeTruthy()
  expect(screen.getByRole('link', { name: /打开候选/ }).getAttribute('href')).toBe('https://en.wikipedia.org/wiki/Pan_(genus)')
  expect(loadWikipediaMapping).not.toHaveBeenCalled()
})

it('renders distinct candidate links for the same Wikidata item', async () => {
  const item = 'https://www.wikidata.org/entity/Q1'
  const urls = ['https://en.wikipedia.org/wiki/Example', 'https://fr.wikipedia.org/wiki/Exemple']
  vi.mocked(loadCatalogueWikipedia).mockResolvedValue({ status: 'candidate', options: urls.map(url => ({ item, parentNames: [], url })) })
  render(<WikipediaWindow name="Example" catalogueId="COL1" onClose={vi.fn()} />)
  const links = await screen.findAllByRole('link', { name: /打开候选/ })
  expect(links.map(link => link.getAttribute('href'))).toEqual(urls)
})

it('renders an unkeyed candidate without an empty identifier', async () => {
  vi.mocked(loadCatalogueWikipedia).mockResolvedValue({ status: 'candidate', options: [{ item: '', parentNames: ['异名候选'], url: 'https://ceb.wikipedia.org/wiki/Example' }] })
  render(<WikipediaWindow name="Example" catalogueId="COL1" onClose={vi.fn()} />)
  const link = await screen.findByRole('link', { name: /打开候选/ })
  expect(link.getAttribute('href')).toBe('https://ceb.wikipedia.org/wiki/Example')
  expect(link.closest('li')?.querySelector('details')).toBeNull()
})

it('retries after a network failure', async () => {
  vi.mocked(loadWikipediaMapping).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ entries: { Human: { status: 'matched', url: 'https://en.wikipedia.org/wiki/Human' } } })
  render(<WikipediaWindow name="Human" onClose={vi.fn()} />)
  await screen.findByRole('alert')
  fireEvent.click(screen.getByRole('button', { name: '重试读取链接' }))
  expect(await screen.findByRole('link', { name: /打开完整/ })).toBeTruthy()
  expect(loadWikipediaMapping).toHaveBeenCalledTimes(2)
})

it('ignores a late response after the dialog deadline', async () => {
  vi.useFakeTimers()
  let resolve!: (value: Awaited<ReturnType<typeof loadWikipediaMapping>>) => void
  vi.mocked(loadWikipediaMapping).mockReturnValue(new Promise(done => { resolve = done }))
  render(<WikipediaWindow name="Human" onClose={vi.fn()} />)
  await act(async () => { await vi.advanceTimersByTimeAsync(15000) })
  expect(screen.getByRole('alert').textContent).toContain('超时')
  await act(async () => { resolve({ entries: { Human: { status: 'matched', url: 'https://en.wikipedia.org/wiki/Human' } } }) })
  expect(screen.getByRole('alert')).toBeTruthy()
  expect(screen.queryByRole('link', { name: /打开完整/ })).toBeNull()
})

it('ignores the previous node when switching quickly', async () => {
  let resolve!: (value: Awaited<ReturnType<typeof loadCatalogueWikipedia>>) => void
  vi.mocked(loadCatalogueWikipedia).mockReturnValueOnce(new Promise(done => { resolve = done })).mockResolvedValueOnce({ status: 'matched', url: 'https://en.wikipedia.org/wiki/Second' })
  const view = render(<WikipediaWindow name="First" catalogueId="one" onClose={vi.fn()} />)
  view.rerender(<WikipediaWindow name="Second" catalogueId="two" onClose={vi.fn()} />)
  await screen.findByRole('link', { name: /打开完整/ })
  await act(async () => { resolve({ status: 'matched', url: 'https://en.wikipedia.org/wiki/First' }) })
  expect(screen.getByRole('link', { name: /打开完整/ }).getAttribute('href')).toContain('/Second')
})

it('restores focus on close and ignores an unfinished response', async () => {
  let resolve!: (value: Awaited<ReturnType<typeof loadWikipediaMapping>>) => void
  vi.mocked(loadWikipediaMapping).mockReturnValueOnce(new Promise(done => { resolve = done }))
  const opener = document.createElement('button')
  document.body.append(opener)
  opener.focus()
  const view = render(<WikipediaWindow name="Human" onClose={vi.fn()} />)
  view.unmount()
  expect(document.activeElement).toBe(opener)
  await act(async () => { resolve({ entries: {} }) })
  expect(screen.queryByRole('dialog')).toBeNull()
  opener.remove()
})

it('links only published catalogue languages using the encoded ID and keeps the external link', async () => {
  const fetchManifest = vi.fn().mockResolvedValue(new Response(JSON.stringify({ formatVersion: 1, entries: { atlas: {}, catalogue: { 'id/空 格': { en: true, zh: true } } } })))
  vi.stubGlobal('fetch', fetchManifest)
  vi.mocked(loadCatalogueWikipedia).mockResolvedValue({ status: 'matched', url: 'https://en.wikipedia.org/wiki/Example' })
  render(<WikipediaWindow name="Example" catalogueId="id/空 格" onClose={vi.fn()} />)
  expect((await screen.findByRole('link', { name: 'Read in English' })).getAttribute('href')).toBe(`${import.meta.env.BASE_URL}wikipedia-reading/catalogue/~00690064002f7a7a0020683c/en/index.html`)
  expect(screen.getByRole('link', { name: '中文全文' }).getAttribute('href')).toContain('/zh/index.html')
  expect((await screen.findByRole('link', { name: /打开完整/ })).getAttribute('href')).toBe('https://en.wikipedia.org/wiki/Example')
  expect(fetchManifest).toHaveBeenCalledWith(`${import.meta.env.BASE_URL}wikipedia-reading/manifest.json`, {
    signal: expect.any(AbortSignal),
  })
})

it('uses the atlas namespace and omits an unpublished language', async () => {
  vi.stubGlobal('fetch', vi.fn((url: string) => Promise.resolve(url.includes('wikipedia-reading/')
    ? new Response(JSON.stringify({ formatVersion: 1, entries: { atlas: { example: { zh: true, en: false } }, catalogue: {} } }))
    : new Response('', { status: 404 }))))
  render(<WikipediaWindow name="Example" atlasId="example" onClose={vi.fn()} />)
  expect((await screen.findByRole('link', { name: '中文全文' })).getAttribute('href')).toBe(`${import.meta.env.BASE_URL}wikipedia-reading/atlas/example/zh/index.html`)
  expect(screen.queryByRole('link', { name: 'Read in English' })).toBeNull()
  expect(screen.getByRole('link', { name: /在 Wikipedia 搜索/ })).toBeTruthy()
})

it('links a published colon-bearing node ID to its portable path', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ formatVersion: 1, entries: { atlas: {}, catalogue: { 'txn:157112': { en: true } } } }))))
  render(<WikipediaWindow name="Example" catalogueId="txn:157112" onClose={vi.fn()} />)
  expect((await screen.findByRole('link', { name: 'Read in English' })).getAttribute('href')).toBe(`${import.meta.env.BASE_URL}wikipedia-reading/catalogue/~00740078006e003a003100350037003100310032/en/index.html`)
})

it.each(['missing', 'offline', 'invalid', 'unpublished'])('keeps the original window when the reading manifest is %s', async scenario => {
  const fetchManifest = scenario === 'offline' ? vi.fn().mockRejectedValue(new Error('offline')) : vi.fn().mockResolvedValue(
    scenario === 'missing' ? new Response('', { status: 404 }) : new Response(JSON.stringify(scenario === 'invalid'
      ? { formatVersion: 2, entries: { catalogue: { one: { en: true } } } }
      : { formatVersion: 1, entries: { atlas: {}, catalogue: {} } })),
  )
  vi.stubGlobal('fetch', fetchManifest)
  render(<WikipediaWindow name="Example" catalogueId="one" onClose={vi.fn()} />)
  expect(await screen.findByText(/链接尚未确认/)).toBeTruthy()
  await act(async () => { await Promise.resolve() })
  expect(screen.queryByRole('region', { name: '站内完整阅读' })).toBeNull()
  expect(screen.getByRole('link', { name: /在 Wikipedia 搜索/ })).toBeTruthy()
})

it('ignores a late reading manifest for the previous node', async () => {
  let resolveFirst!: (response: Response) => void
  vi.stubGlobal('fetch', vi.fn().mockReturnValueOnce(new Promise<Response>(done => { resolveFirst = done })).mockResolvedValueOnce(
    new Response(JSON.stringify({ formatVersion: 1, entries: { atlas: {}, catalogue: { two: { zh: true } } } })),
  ))
  const view = render(<WikipediaWindow name="First" catalogueId="one" onClose={vi.fn()} />)
  view.rerender(<WikipediaWindow name="Second" catalogueId="two" onClose={vi.fn()} />)
  expect((await screen.findByRole('link', { name: '中文全文' })).getAttribute('href')).toContain('/catalogue/two/')
  await act(async () => { resolveFirst(new Response(JSON.stringify({ formatVersion: 1, entries: { catalogue: { one: { en: true } } } }))) })
  expect(screen.queryByRole('link', { name: 'Read in English' })).toBeNull()
  expect(screen.getByRole('link', { name: '中文全文' }).getAttribute('href')).toContain('/catalogue/two/')
})
