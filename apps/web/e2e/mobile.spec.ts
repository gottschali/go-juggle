import { expect, test, type Page } from '@playwright/test'

// Phone layout checks; the mobile project runs them, the desktop one skips.
test.skip(({ isMobile }) => !isMobile, 'phone layout only')

/** True when the page is wider than the screen, so it scrolls sideways. */
const overflowsSideways = async (page: Page) =>
  (await page.locator('html').evaluate((html) => html.scrollWidth)) > page.viewportSize()!.width

for (const path of ['/', '/apps/info', '/apps/generator', '/apps/diagram', '/apps/trainer']) {
  test(`${path} fits the screen without sideways scrolling`, async ({ page }) => {
    await page.goto(path)
    await expect(page.getByRole('main')).toBeVisible()
    expect(await overflowsSideways(page)).toBe(false)
  })
}

test('a modal opens as a bottom sheet', async ({ page }) => {
  await page.goto('/apps/info')
  // Signed out, the header's Log in button opens the login modal.
  await page.getByRole('banner').getByRole('button', { name: 'Log in' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  const viewport = page.viewportSize()!
  // Full width, resting on the bottom edge, once the open transition ends.
  await expect(async () => {
    const box = (await dialog.boundingBox())!
    expect(box.width).toBeCloseTo(viewport.width, 0)
    expect(box.y + box.height).toBeCloseTo(viewport.height, 0)
  }).toPass({ timeout: 2_000 })
})
