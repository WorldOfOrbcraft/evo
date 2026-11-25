import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

const currentDatasetVersion = async (page: Page) => page.evaluate(async () => {
  const current = await fetch('/evo/data/current.json', { cache: 'no-store' }).then((response) => response.json()) as { datasetVersion: string }
  return current.datasetVersion
})

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem('evo-explorer-guide-v2', 'dismissed'))
})

async function openAtlasMenu(page: Page) {
  await page.getByRole('button', { name: 'EVO ☰', exact: true }).click()
}

async function openMapPanels(page: Page, detailed = false) {
  const projectionMenu = page.getByText('Map projection · + / −', { exact: true })
  await projectionMenu.click()
  await page.getByRole('button', { name: 'Show map panels', exact: true }).click()
  await projectionMenu.click()
  if (detailed) {
    const viewsMenu = page.getByText('Views & tools', { exact: true })
    await viewsMenu.click()
    await page.getByRole('button', { name: 'Open detailed tools', exact: true }).click()
    await viewsMenu.click()
  }
}

test('language switch localizes a published event and persists', async ({ page }) => {
  await page.goto('./#/events?id=dapingian-cryptospores')
  await expect(page.getByRole('heading', { name: 'Dapingian spores record plants on emerged land' })).toBeVisible()
  await openAtlasMenu(page)
  await page.getByRole('button', { name: '中文', exact: true }).click()
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
  const localized = page.getByRole('heading', { name: '大坪期孢子留下的早期陆地植物证据' })
  await expect(localized).toBeVisible()
  await page.reload()
  await expect(localized).toBeVisible()
})

test('global search indexes structured Chinese ontology and interval names', async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem('evo-atlas-language', 'zh'))
  await page.goto('./#/home')
  await openAtlasMenu(page)
  await page.locator('.global-search-trigger').click()
  const search = page.getByPlaceholder('搜索类群、地质时段、事件、地点…')

  await search.fill('哺乳动物')
  await expect(page.getByRole('button', { name: /哺乳动物.*Mammalia/ })).toBeVisible()

  await search.fill('侏罗纪')
  await expect(page.getByRole('button', { name: /^时间 侏罗纪 Jurassic$/ })).toBeVisible()
})

test('global search distinguishes accepted species from synonyms and links to the retired-node notice', async ({ page }) => {
  await page.goto('./#/catalog')
  await openAtlasMenu(page)
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  const search = page.getByPlaceholder('Search taxa, intervals, events, places…')
  await search.fill('Felis leo')
  await expect(page.locator('button.catalogue-search-result', { hasText: 'Felis leo' }).first()).toContainText('synonym · resolves to accepted 4CGXP')
  await search.fill('Homo sapiens')
  const result = page.locator('button.catalogue-search-result', { hasText: 'Homo sapiens' }).first()
  await expect(result).toContainText('Accepted species name')
  await result.click()
  await expect(page).toHaveURL(/#\/registry\?release=COL26\.8&id=6MB3T$/)
  await expect(page.getByRole('heading', { name: 'Node pages are temporarily offline' })).toBeVisible()
})

test('retired reader links direct visitors to the current species tree or map', async ({ page }) => {
  for (const route of ['taxa?id=perissodactyla', 'pbdb?id=106418']) {
    await page.goto(`./#/${route}`)
    await expect(page.getByRole('heading', { name: 'Node pages are temporarily offline' })).toBeVisible()
    await page.getByRole('button', { name: 'Open species tree' }).click()
    await expect(page).toHaveURL(/view=tree/)
  }
  await page.goto('./#/stories?id=early-land-plant-evidence-trail')
  await expect(page.getByRole('heading', { name: 'Topics are temporarily offline' })).toBeVisible()
  await page.getByRole('button', { name: 'Return to the map', exact: true }).click()
  await expect(page).toHaveURL(/#\/home/)
})

test('comparison scenes hydrate both requested profile subjects', async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem('evo-atlas-language', 'en'))
  await page.goto('./#/compare?left=metamynodon&right=paraceratherium')

  await expect(page.getByLabel('Taxon A')).toHaveValue('metamynodon')
  await expect(page.getByLabel('Taxon B')).toHaveValue('paraceratherium')
})

test('published reconstruction images disclose AI assistance and uncertainty', async ({ page }) => {
  await page.goto('./media/asteroxylon-interpretive-reconstruction/')
  await expect(page.getByRole('heading', { name: 'Asteroxylon rooting-system interpretive reconstruction' })).toBeVisible()
  await expect(page.getByRole('img', { name: /Asteroxylon/ })).toBeVisible()
  await expect(page.getByText(/AI-assisted interpretive reconstruction/).first()).toBeVisible()
  await expect(page.getByText(/Asteroxylon is a species-level exemplar/).first()).toBeVisible()
})

test('Catalogue search returns every usage in an exact-name homonym cluster larger than 12', async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem('evo-atlas-language', 'en'))
  await page.goto('./#/catalog')
  await openAtlasMenu(page)
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await page.getByPlaceholder('Search taxa, intervals, events, places…').fill('Phimenes flavopictum Blanchard, 1845')

  await expect(page.locator('button.catalogue-search-result')).toHaveCount(16)
  await expect(page.locator('.catalogue-search-heading small')).not.toContainText('showing 12')
})

test('global search distinguishes registry verification failures from no matches', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, locale: 'en-US', serviceWorkers: 'block' })
  const page = await context.newPage()
  await page.addInitScript(() => window.localStorage.setItem('evo-atlas-language', 'en'))
  await page.route('**/catalogue/**', (route) => route.abort())
  await page.goto('./#/catalog')
  await openAtlasMenu(page)
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await page.getByPlaceholder('Search taxa, intervals, events, places…').fill('Homo sapiens')
  await expect(page.getByText('The species registry is unavailable, or shard verification failed.')).toBeVisible()
  await expect(page.getByText(/No catalog entry matches/)).toHaveCount(0)
  await page.unroute('**/catalogue/**')
  await page.getByRole('button', { name: 'Retry search' }).click()
  await expect(page.locator('button.catalogue-search-result', { hasText: 'Homo sapiens' }).first()).toBeVisible()
  await expect(page.getByRole('button', { name: 'Retry search' })).toHaveCount(0)
  await context.close()
})

test('Data Lab localizes validation errors and reports export completion', async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem('evo-atlas-language', 'zh'))
  await page.goto('./#/lab')

  await page.getByLabel('较老边界（Ma）').fill('10')
  await page.getByLabel('较新边界（Ma）').fill('20')
  await page.getByRole('button', { name: '运行查询 →' }).click()
  await expect(page.getByRole('alert')).toContainText('较老边界必须大于或等于较年轻边界')

  await page.getByLabel('较老边界（Ma）').fill('20')
  await page.getByLabel('较新边界（Ma）').fill('10')
  await page.getByRole('button', { name: '运行查询 →' }).click()
  await expect(page.locator('.lab-results__toolbar strong')).toContainText(/匹配 .* 条/)
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: '导出数据包 .zip' }).click()
  await downloadPromise
  await expect(page.getByRole('button', { name: '导出已就绪' })).toBeVisible()
})

test('deep links keep route state and do not coerce a missing age to zero', async ({ page }) => {
  await page.goto('./#/explore?taxon=perissodactyla')
  await expect(page).toHaveTitle('Explore — Evo Atlas')
  await expect(page.getByText('66.0', { exact: true })).toBeVisible()
  await expect.poll(() => page.url()).toContain('age=66.0')
  expect(page.url()).not.toContain('age=0.0')
})

test('the keyboard skip link focuses the main content without changing routes', async ({ page }) => {
  await page.goto('./#/events?id=dapingian-cryptospores')
  const originalHash = await page.evaluate(() => window.location.hash)
  await page.getByRole('button', { name: 'Skip to atlas content' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('#main-content')).toBeFocused()
  expect(await page.evaluate(() => window.location.hash)).toBe(originalHash)
})

test('Explorer restores state and removes the unsupported global model parameter', async ({ page }) => {
  await page.goto('./#/explore?age=12.3&older=20&younger=5&view=map&lat=10&lng=20&zoom=3&markers=points&coords=modern&land=0&treeMode=fossil-range&model=test-model')
  await openMapPanels(page, true)
  const datasetVersion = await currentDatasetVersion(page)
  await expect(page.getByRole('button', { name: 'modern' })).toHaveClass(/is-active/)
  await expect(page.getByRole('spinbutton', { name: 'Age in millions of years' })).toHaveValue('12.3')
  await expect(page.locator('.projected-map__vectors')).toHaveAttribute('data-center', '10,20')
  await expect(page.locator('.projected-map__vectors')).toHaveAttribute('data-zoom', '3')
  await expect.poll(() => page.url()).toContain(`dataset=${datasetVersion}`)
  for (const fragment of ['older=20', 'younger=5', 'lat=10.000', 'lng=20.000', 'zoom=3.00', 'markers=points', 'treeMode=fossil-range']) {
    expect(page.url()).toContain(fragment)
  }
  expect(page.url()).not.toContain('model=')
  expect(page.url()).not.toContain('land=')
})

test('Explorer requires confirmation before replacing a mismatched dataset version', async ({ page }) => {
  await page.goto('./#/explore?dataset=2025.01-old&age=66')
  const datasetVersion = await currentDatasetVersion(page)
  await expect(page.getByRole('alertdialog')).toContainText('2025.01-old')
  expect(page.url()).toContain('dataset=2025.01-old')
  await page.getByRole('button', { name: 'Use current dataset' }).click()
  await expect.poll(() => page.url()).toContain(`dataset=${datasetVersion}`)
})

test('a service-worker upgrade removes dataset A caches and dataset B remains coherent', async ({ page }) => {
  await page.goto('./#/home')
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
    const oldCache = await caches.open('evo-runtime-data-2026.08-static-v3')
    await oldCache.put('/evo/data/packages/atlas-core/manifest.json', new Response(JSON.stringify({ version: '2026.08-static-v3' })))
    const upgraded = await navigator.serviceWorker.register('/evo/sw.js?upgrade-test=2026.08-static-v5-rc7', { scope: '/evo/upgrade-test/' })
    const worker = upgraded.installing ?? upgraded.waiting ?? upgraded.active
    if (worker?.state !== 'activated') await new Promise<void>((resolve) => worker?.addEventListener('statechange', () => {
      if (worker.state === 'activated') resolve()
    }))
    await upgraded.unregister()
  })
  await expect.poll(() => page.evaluate(async () => (await caches.keys()).includes('evo-runtime-data-2026.08-static-v3'))).toBe(false)

  await page.goto('./#/info?tab=sources')
  const releaseState = await page.evaluate(async () => {
    const current = await fetch('/evo/data/current.json', { cache: 'no-store' }).then((response) => response.json()) as {
      datasetVersion: string
      releaseBase: string
      packages: { manifests: Record<string, { url: string }> }
    }
    const manifestFiles = Object.values(current.packages.manifests)
    const history = await fetch('/evo/data/releases.json', { cache: 'no-store' }).then((response) => response.json()) as { releases: Array<{ datasetVersion: string }> }
    const versions = await Promise.all(manifestFiles.map((file) => fetch(`/evo/data/${file.url}`).then((response) => response.json()).then((manifest) => manifest.version as string)))
    return { datasetVersion: current.datasetVersion, releaseBase: current.releaseBase, urls: manifestFiles.map((file) => file.url), versions, retained: history.releases.map((entry) => entry.datasetVersion) }
  })
  expect(releaseState.releaseBase).toBe(`releases/${releaseState.datasetVersion}/`)
  expect(releaseState.urls.every((url) => url.startsWith(releaseState.releaseBase))).toBe(true)
  expect(releaseState.versions.every((version) => version === releaseState.datasetVersion)).toBe(true)
  expect(releaseState.retained[0]).toBe(releaseState.datasetVersion)

  await page.evaluate(async () => { await caches.open('evo-runtime-data-manual-clear-test') })
  await page.getByRole('button', { name: 'Clear offline data' }).click()
  await expect.poll(() => page.evaluate(async () => (await caches.keys()).filter((name) => name.startsWith('evo-runtime-data-') || name.startsWith('evo-explicit-offline-packages-')))).toEqual([])
})

test('an active service worker does not replace static knowledge pages with the app shell', async ({ page }) => {
  await page.goto('./#/home')
  await page.evaluate(async () => { await navigator.serviceWorker.ready })
  await page.goto('./media/asteroxylon-interpretive-reconstruction/')
  await expect(page).toHaveTitle('Asteroxylon rooting-system interpretive reconstruction — Evo Atlas')
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://evo-lovat.vercel.app/evo/media/asteroxylon-interpretive-reconstruction/')
  await expect(page.locator('script[type="application/ld+json"]')).toHaveCount(1)
})

test('browser back and forward preserve hash navigation', async ({ page }) => {
  await page.goto('./#/home')
  await openAtlasMenu(page)
  await page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('button', { name: 'Groups & species', exact: true }).click()
  await expect(page).toHaveTitle('Catalog — Evo Atlas')
  await page.goBack()
  await expect(page).toHaveTitle('Paleomap and species tree — Evo Atlas')
  await page.goForward()
  await expect(page).toHaveTitle('Catalog — Evo Atlas')
})

test.describe('mobile Explorer controls', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

  test('opens and closes the evidence panel with touch input', async ({ page }) => {
    await page.goto('./#/explore?age=66')
    await page.getByText('Views & tools', { exact: true }).tap()
    const inspector = page.locator('aside.explorer-inspector')
    await page.getByRole('button', { name: 'Evidence', exact: true }).tap()
    await expect(inspector).toHaveClass(/is-open/)
    await page.getByText('Views & tools', { exact: true }).tap()
    await page.getByRole('button', { name: 'Close evidence panel' }).tap()
    await expect(inspector).toHaveCount(0)
  })
})

test('dense CAO2024 coastlines select and request distinct frames within the Cretaceous', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, locale: 'en-US', serviceWorkers: 'block' })
  const page = await context.newPage()
  await page.addInitScript(() => {
    window.localStorage.setItem('evo-explorer-guide-v2', 'dismissed')
    window.localStorage.setItem('evo-atlas-language', 'en')
  })
  const coastlineRequests: string[] = []
  page.on('request', (request) => {
    if (/\/maps\/coastlines\/ma-[\d.]+\.json\.gz(?:[?#]|$)/.test(request.url())) coastlineRequests.push(request.url())
  })

  await page.goto('./#/explore?view=map&age=102')
  await openMapPanels(page)
  await expect(page.getByText('CAO2024 nearest frame 100 Ma · requested 102 Ma · Δ 2 Myr', { exact: true })).toBeVisible()
  await expect.poll(() => coastlineRequests.some((url) => url.includes('/maps/coastlines/ma-0100.000.json.gz'))).toBe(true)

  const ageInput = page.locator('.explorer-timeline input[type="number"]')
  await ageInput.fill('108')
  await expect(page.getByText('CAO2024 nearest frame 110 Ma · requested 108 Ma · Δ 2 Myr', { exact: true })).toBeVisible()
  await expect.poll(() => coastlineRequests.some((url) => url.includes('/maps/coastlines/ma-0110.000.json.gz'))).toBe(true)
  expect(new Set(coastlineRequests.map((url) => url.match(/ma-[\d.]+\.json\.gz/)?.[0]).filter(Boolean)).size).toBeGreaterThanOrEqual(2)

  await context.close()
})

test('the complete PaleoDEM series loads one Web preview grid per selected age and renders projected terrain', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, locale: 'en-US', serviceWorkers: 'block' })
  const page = await context.newPage()
  await page.addInitScript(() => {
    window.localStorage.setItem('evo-explorer-guide-v2', 'dismissed')
    window.localStorage.setItem('evo-atlas-language', 'en')
  })
  const gridRequests: string[] = []
  page.on('request', (request) => {
    if (/\/maps\/paleotopography\/scotese-wright-2018-paleodem-v2\/grids\/ma-\d{4}\.preview-03deg\.i16\.gz(?:[?#]|$)/.test(request.url())) {
      gridRequests.push(request.url())
    }
  })

  await page.goto('./#/explore?view=map&age=65&projection=mercator')
  await openMapPanels(page, true)
  const terrain = page.getByLabel('PALEOMAP elevation and bathymetry')
  await expect(terrain).toBeEnabled()
  await terrain.check()
  await expect(page.getByText(/Nearest nominal frame 65 Ma for requested 65 Ma; no temporal interpolation/)).toBeVisible()
  await expect(page.getByText('Internal NetCDF description: PALEOMAP:KT_Boundary, 66 Ma', { exact: true })).toBeVisible()
  await expect(page.getByText(/Web and browser-offline use a checksummed 0.3° exact every-third-cell preview/)).toBeVisible()
  await expect(page.getByText(/Web Mercator display ends at ±85.051° latitude/)).toBeVisible()
  await expect(page.getByText(/independent of CAO2024 geometry, CAO2024 observations and PBDB palaeocoordinates/)).toBeVisible()
  await expect.poll(() => gridRequests.filter((url) => url.includes('ma-0065.preview-03deg.i16.gz')).length).toBe(1)
  await expect.poll(() => page.locator('canvas.projected-map__terrain').evaluateAll((canvases) => canvases.some((canvas) => {
    const context = (canvas as HTMLCanvasElement).getContext('2d')
    if (!context) return false
    const pixels = context.getImageData(0, 0, (canvas as HTMLCanvasElement).width, (canvas as HTMLCanvasElement).height).data
    for (let index = 3; index < pixels.length; index += 4) if (pixels[index] !== 0) return true
    return false
  }))).toBe(true)

  const ageInput = page.locator('.explorer-timeline input[type="number"]')
  await ageInput.fill('68')
  await expect(page.getByText(/Nearest nominal frame 70 Ma for requested 68 Ma; no temporal interpolation/)).toBeVisible()
  await expect.poll(() => gridRequests.filter((url) => url.includes('ma-0070.preview-03deg.i16.gz')).length).toBe(1)
  expect(gridRequests).toHaveLength(2)

  await context.close()
})

test('ages beyond the CAO2024 range remain unavailable instead of clamping to 1800 Ma', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, locale: 'en-US', serviceWorkers: 'block' })
  const page = await context.newPage()
  await page.addInitScript(() => {
    window.localStorage.setItem('evo-explorer-guide-v2', 'dismissed')
    window.localStorage.setItem('evo-atlas-language', 'en')
  })
  const coastlineRequests: string[] = []
  page.on('request', (request) => {
    if (/\/maps\/coastlines\//.test(request.url())) coastlineRequests.push(request.url())
  })

  await page.goto('./#/explore?view=map&age=1800.1')
  await openMapPanels(page, true)
  const ledger = page.locator('.map-model-ledger')
  await expect(ledger.locator('div', { has: page.getByText('Requested age', { exact: true }) })).toContainText('1,800.1 Ma')
  await expect(ledger.locator('div', { has: page.getByText('coastlines', { exact: true }) })).toContainText('unavailable')
  await expect(page.getByText('coastlines is unavailable; other verified layers remain visible.', { exact: true })).toBeVisible()
  await expect(page.getByLabel('nearest coastline frame')).toBeDisabled()
  await expect(page.getByText(/CAO2024 nearest frame 1,800 Ma/)).toHaveCount(0)
  expect(coastlineRequests.some((url) => url.includes('ma-1800.000.json.gz'))).toBe(false)

  await context.close()
})

test('a detailed CAO2024 layer reports its independently selected frame age', async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem('evo-atlas-language', 'en'))
  await page.goto('./#/explore?view=map&age=107')
  await openMapPanels(page, true)
  await expect(page.getByText('CAO2024 nearest frame 105 Ma · requested 107 Ma · Δ 2 Myr', { exact: true })).toBeVisible()

  const continentalCrust = page.getByLabel('continental-crust extent')
  await expect(continentalCrust).toBeEnabled()
  await continentalCrust.check()
  const ledger = page.locator('.map-model-ledger')
  await expect(ledger.locator('div', { has: page.getByText('coastlines', { exact: true }) })).toContainText('105 Ma · Δ 2 Myr')
  await expect(ledger.locator('div', { has: page.getByText('continentalPolygons', { exact: true }) })).toContainText('104.55 Ma · Δ 2.45 Myr')
})

test('CAO2024 point data loads separately from geometry and exposes source fields', async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem('evo-atlas-language', 'en'))
  await page.goto('./#/explore?view=map&age=1000')

  await openMapPanels(page, true)
  const observations = page.getByRole('checkbox', { name: /Palaeomagnetic poles and sample sites/ })
  await expect(observations).toBeEnabled()
  await observations.check()
  await expect(page.getByText('Palaeomagnetic poles and sample sites · 15', { exact: true })).toBeVisible()
  await expect(page.getByText('Observation points are source data or model constraints, not geometry, terrain, elevation or bathymetry. Raw source positions never replace missing reconstructed positions.')).toBeVisible()

  await page.getByText('Text and table alternative', { exact: true }).click()
  await expect(page.getByText(/15 reconstructed observations intersect 1,000 Ma/)).toBeVisible()
  await page.getByRole('button', { name: 'View raw fields' }).first().click()
  await expect(page.getByRole('region', { name: 'CAO2024 observation details' })).toContainText('Source feature ID')
  await expect(page.getByRole('region', { name: 'CAO2024 observation details' })).toContainText('not supplied by this source feature')
})

for (const route of ['#/home', '#/events?id=dapingian-cryptospores', '#/explore?view=tree&treeMode=cladogram&age=20', '#/lab', '#/compare']) {
  test(`has no serious automated accessibility violations on ${route}`, async ({ page }) => {
    await page.goto(`./${route}`)
    await page.waitForLoadState('networkidle')
    const results = await new AxeBuilder({ page }).analyze()
    const serious = results.violations.filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
    expect(serious).toEqual([])
  })
}
