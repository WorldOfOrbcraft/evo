import { expect, test } from '@playwright/test'

test('a retired reading link returns Chinese mobile visitors to the map', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.addInitScript(() => {
    localStorage.setItem('evo-atlas-language', 'zh')
    localStorage.setItem('evo-explorer-guide-v2', 'dismissed')
  })
  await page.goto('./#/stories?reading=chimpanzees-in-place')
  await expect(page.getByRole('heading', { name: '专题暂时下线' })).toBeVisible()
  await page.getByRole('button', { name: '返回古地图' }).click()
  await expect(page).toHaveURL(/#\/home(?:\?|$)/)
  await expect(page.locator('.projected-map__vectors')).toBeVisible()
})

test('static publication excludes former English and Chinese reading chapters', async ({ request }) => {
  for (const path of ['./read/hoofed-branches/', './zh/read/hoofed-branches/']) {
    const response = await request.get(path)
    // Vite can serve the SPA shell at an absent route; the public host can return 404.
    expect([200, 404]).toContain(response.status())
    if (response.ok()) expect(await response.text()).toContain('<div id="root"></div>')
  }
})
