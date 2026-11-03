import { expect, test, type Page } from '@playwright/test'

// Phone layout checks; the mobile project runs them, the desktop one skips.
test.skip(({ isMobile }) => !isMobile, 'phone layout only')

/**
 * True when the page is wider than the screen. A phone then either scrolls
 * it sideways or widens the layout viewport and zooms the page out, so
 * both widths are checked.
 */
const overflowsSideways = async (page: Page) => {
  const { scrollWidth, innerWidth } = await page.locator('html').evaluate((html) => ({
    scrollWidth: html.scrollWidth,
    innerWidth: html.ownerDocument.defaultView?.innerWidth ?? 0,
  }))
  const screen = page.viewportSize()!.width
  return scrollWidth > screen || innerWidth > screen
}

for (const path of [
  '/',
  '/apps/info',
  '/apps/generator',
  '/apps/transition-grid',
  '/apps/trainer',
]) {
  test(`${path} fits the screen without sideways scrolling`, async ({ page }) => {
    await page.goto(path)
    await expect(page.getByRole('main')).toBeVisible()
    // Diagrams and charts render after the page shell, some from the
    // local WASM module with no network request to wait on: sample the
    // width for a while rather than once.
    await page.waitForLoadState('networkidle')
    for (let i = 0; i < 6; i++) {
      expect(await overflowsSideways(page)).toBe(false)
      await page.waitForTimeout(250)
    }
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
