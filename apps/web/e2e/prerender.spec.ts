import { expect, test, type Page } from '@playwright/test'

// The pages the build prerenders (src/prerender.tsx), which the app draws over
// once it runs: a visitor is reading by then, so nothing may move.

/** Opens a page without letting the app run yet; the answer lets it, and waits for it. */
async function openBeforeTheApp(page: Page, path: string) {
  let release = () => {}
  const released = new Promise<void>((resolve) => (release = resolve))
  await page.route('**/assets/*.js', async (route) => {
    await released
    await route.continue()
  })
  await page.goto(path, { waitUntil: 'commit' })
  await expect(page.locator('#root[data-page]').getByRole('heading').first()).toBeVisible()
  return async () => {
    release()
    // Only the app has the footer.
    await expect(page.locator('footer')).toBeAttached()
  }
}

/** Where what both have is: the logo, and the title with the text after it, if any. */
const places = (page: Page) =>
  page.evaluate(async () => {
    await document.fonts.ready
    const title = document.querySelector('main :is(h1, h2)')
    return [document.querySelector('header a'), title, title?.nextElementSibling]
      .flatMap((element) => element?.getBoundingClientRect() ?? [])
      .map(({ x, y, width, height }) => [x, y, width, height].map(Math.round))
  })

for (const path of ['/', '/apps/siteswap', '/apps/lists', '/help', '/blog']) {
  test(`${path} stays in place as the app takes over`, async ({ page }) => {
    const startTheApp = await openBeforeTheApp(page, path)
    const before = await places(page)
    await startTheApp()
    expect(await places(page)).toEqual(before)
  })
}

test('an app stays in place beside the navbar @desktop', async ({ page }) => {
  const startTheApp = await openBeforeTheApp(page, '/apps/lists')
  const before = await places(page)
  await startTheApp()
  expect(await places(page)).toEqual(before)
})

const scrollTo = (page: Page, y: number) => page.evaluate((top) => window.scrollTo(0, top), y)
const scrollY = (page: Page) => page.evaluate(() => Math.round(window.scrollY))

test('a page stays where it was scrolled to as the app takes over', async ({ page }) => {
  const startTheApp = await openBeforeTheApp(page, '/help')
  await scrollTo(page, 300)
  await startTheApp()
  expect(await scrollY(page)).toBe(300)
})

// One the prerendered page has the room for, and one it has not.
for (const [path, y] of [
  ['/help', 500],
  ['/apps/generator', 150],
] as const) {
  test(`${path} is where it was left after a reload and on the way back, and at its top on a new visit`, async ({
    page,
  }) => {
    await page.goto(path)
    await expect(page.locator('footer')).toBeAttached()
    await expect.poll(() => scrollTo(page, y).then(() => scrollY(page))).toBe(y)
    await page.reload()
    await expect(page.locator('footer')).toBeAttached()
    expect(await scrollY(page)).toBe(y)

    await page.goto('/about')
    await expect(page.locator('footer')).toBeAttached()
    await page.goBack()
    await expect(page.locator('footer')).toBeAttached()
    expect(await scrollY(page)).toBe(y)

    await page.goto(`${path}?again`)
    await expect(page.locator('footer')).toBeAttached()
    expect(await scrollY(page)).toBe(0)
  })
}
