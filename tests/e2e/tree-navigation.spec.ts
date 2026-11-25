import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('evo-atlas-language', 'zh')
    localStorage.setItem('evo-explorer-guide-v2', 'dismissed')
  })
})

test('the corner tree control explains its destination and returns to the saved map', async ({ page }) => {
  await page.goto('./#/home?age=66&lat=12&lng=30&zoom=3&taxon=tetrapoda')
  await expect(page.locator('.projected-map__vectors')).toBeVisible()
  const switcher = page.getByRole('button', { name: '前往物种树', exact: true })
  await switcher.hover()
  await expect(page.getByRole('tooltip', { name: '前往物种树' })).toBeVisible()
  await switcher.click()
  const tree = page.getByRole('tree', { name: '生命树的导航本体可视化' })
  await expect(tree).toBeVisible()
  await expect(tree.locator('[aria-selected="true"]')).toHaveAttribute('aria-label', /四足|Tetrapoda|Tetrapods/)
  await page.getByRole('button', { name: '返回古地图', exact: true }).click()
  await expect(page.locator('.projected-map__vectors')).toBeVisible()
  const params = new URLSearchParams(page.url().split('?')[1])
  expect(params.get('age')).toBe('66.0')
  expect(params.get('lat')).toBe('12.000')
  expect(params.get('lng')).toBe('30.000')
  expect(params.get('zoom')).toBe('3.00')
})
