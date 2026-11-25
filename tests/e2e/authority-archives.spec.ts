import { expect, test } from '@playwright/test'

test('legacy authority and ITIS readers stay offline without loading source rows', async ({ page }) => {
  const sourceRequests: string[] = []
  page.on('request', request => {
    const path = new URL(request.url()).pathname
    if (/\/itis-.*\.jsonl(?:\.gz)?$|\/(?:worms-|osf-orthoptera-|chilobase-|scorpion-files-).*\.json(?:\.gz)?$/.test(path)) {
      sourceRequests.push(path)
    }
  })

  for (const id of ['322C4', '3FFQ3']) {
    await page.goto(`./?lang=en#/registry?release=COL26.8&id=${id}`)
    await expect(page.getByRole('heading', { name: 'Node pages are temporarily offline' })).toBeVisible()
    await expect(page.locator('.catalogue-authority-disclosure')).toHaveCount(0)
  }
  expect(sourceRequests).toEqual([])
})

test('Crocodylia remains searchable in the full catalogue tree', async ({ page }) => {
  await page.goto('./?lang=en#/home?view=tree')
  await page.getByRole('button', { name: 'Open full catalogue tree' }).click()
  await page.getByLabel(/Search names/).fill('Crocodylia')
  const result = page.locator('.backend-tree__results button').filter({ has: page.getByText('Crocodylia', { exact: true }) }).first()
  await expect(result).toBeVisible({ timeout: 30000 })
  await result.click()
  await expect(page.locator('.backend-tree__path').getByText('Crocodylia', { exact: true })).toBeVisible()
})
