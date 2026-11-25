import { expect, test, type Page } from '@playwright/test'

const currentDatasetVersion = async (page: Page) => page.evaluate(async () => {
  const current = await fetch('/evo/data/current.json', { cache: 'no-store' }).then((response) => response.json()) as { datasetVersion: string }
  return current.datasetVersion
})

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.localStorage.setItem('evo-atlas-language', 'en')
    window.localStorage.setItem('evo-explorer-guide-v2', 'dismissed')
  })
})

test('@cross-browser public navigation opens the species tree', async ({ page }) => {
  await page.goto('./#/home')
  await page.getByRole('button', { name: 'EVO ☰', exact: true }).click()
  const navigation = page.getByRole('navigation', { name: 'Primary navigation' })
  for (const label of ['Paleomap', 'Groups & species', 'Tools']) {
    await expect(navigation.getByRole('button', { name: label, exact: true })).toBeVisible()
  }

  await navigation.getByRole('button', { name: 'Groups & species', exact: true }).click()
  await expect(page).toHaveTitle('Catalog — Evo Atlas')
  await expect(page.getByRole('heading', { name: 'Groups and species' })).toBeVisible()
  await page.getByRole('button', { name: 'Open species tree', exact: true }).click()
  await expect(page).toHaveURL(/view=tree/)
  await expect(page.getByRole('button', { name: 'Return to the paleomap', exact: true })).toBeVisible()
})

test('@cross-browser static knowledge pages expose metadata and a working app handoff', async ({ page }) => {
  await page.goto('./events/dapingian-cryptospores/')
  await expect(page).toHaveTitle('Dapingian spores record plants on emerged land — Evo Atlas')
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://evo-lovat.vercel.app/evo/events/dapingian-cryptospores/')
  await expect(page.locator('script[type="application/ld+json"]')).toHaveCount(1)

  await expect(page.getByRole('heading', { name: 'References', exact: true })).toBeVisible()
  await page.getByRole('link', { name: /Open in Explorer/ }).click()
  await expect(page).toHaveURL(/#\/events\?id=dapingian-cryptospores/)
  await expect(page.getByRole('heading', { name: 'Dapingian spores record plants on emerged land' })).toBeVisible()
})

test('@cross-browser Explorer restores a versioned share state', async ({ page }) => {
  await page.goto('./#/explore?age=34&view=tree&taxon=perissodactyla')
  const datasetVersion = await currentDatasetVersion(page)
  await expect(page.getByRole('button', { name: 'Return to the paleomap', exact: true })).toBeVisible()
  await expect(page.getByRole('spinbutton', {name:'Age in millions of years'})).toHaveValue('34')
  await expect.poll(() => page.url()).toContain(`dataset=${datasetVersion}`)
})
