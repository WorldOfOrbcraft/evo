import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { PbdbWikipediaLinks } from './PbdbWikipediaLinks'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

it.each(['txn:38483', 'txn:156748', 'txn:294081', 'txn:254448', 'txn:186110'])('offers only advertised Atlas languages for %s', async id => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ formatVersion: 1, entries: { atlas: { [id]: { en: true, zh: false } } } }))))
  render(<PbdbWikipediaLinks id={id} zh={false} />)
  const path = `~${Array.from(id, c => c.charCodeAt(0).toString(16).padStart(4, '0')).join('')}`
  expect((await screen.findByRole('link', { name: 'Read in English' })).getAttribute('href')).toBe(`${import.meta.env.BASE_URL}wikipedia-reading/atlas/${path}/en/index.html`)
  expect(screen.queryByRole('link', { name: '中文全文' })).toBeNull()
})

it('does not request a manifest for an unbound ID', () => {
  const fetchManifest = vi.fn()
  vi.stubGlobal('fetch', fetchManifest)
  render(<PbdbWikipediaLinks id="txn:38484" zh={false} />)
  expect(fetchManifest).not.toHaveBeenCalled()
  expect(screen.queryByRole('link')).toBeNull()
})

it.each(['missing', 'invalid', 'unpublished', 'offline'])('offers no link when the manifest is %s', async scenario => {
  const fetchManifest = scenario === 'offline' ? vi.fn().mockRejectedValue(new Error('offline')) : vi.fn().mockResolvedValue(
    scenario === 'missing' ? new Response('', { status: 404 }) : new Response(JSON.stringify(scenario === 'invalid'
      ? { formatVersion: 2, entries: { atlas: { 'txn:38483': { en: true } } } }
      : { formatVersion: 1, entries: { atlas: {} } })),
  )
  vi.stubGlobal('fetch', fetchManifest)
  render(<PbdbWikipediaLinks id="txn:38483" zh={false} />)
  await waitFor(() => expect(fetchManifest).toHaveBeenCalledOnce())
  await act(async () => { await Promise.resolve() })
  expect(screen.queryByRole('link')).toBeNull()
})

it('ignores a late response for the previously selected ID', async () => {
  let resolveFirst!: (response: Response) => void
  vi.stubGlobal('fetch', vi.fn().mockReturnValueOnce(new Promise<Response>(done => { resolveFirst = done })).mockResolvedValueOnce(
    new Response(JSON.stringify({ formatVersion: 1, entries: { atlas: { 'txn:156748': { zh: true } } } })),
  ))
  const view = render(<PbdbWikipediaLinks id="txn:38483" zh={false} />)
  view.rerender(<PbdbWikipediaLinks id="txn:156748" zh={false} />)
  await screen.findByRole('link', { name: '中文全文' })
  await act(async () => { resolveFirst(new Response(JSON.stringify({ formatVersion: 1, entries: { atlas: { 'txn:38483': { en: true } } } }))) })
  expect(screen.queryByRole('link', { name: 'Read in English' })).toBeNull()
})
