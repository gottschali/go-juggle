import { expect, test } from '@playwright/test'
import { navLink } from './nav'

test(
  'home page renders the app shell and the landing page',
  { tag: '@desktop' },
  async ({ page }) => {
    await page.goto('/')

    await expect(page).toHaveTitle('Go Juggle')
    await expect(
      page.getByRole('heading', { level: 3, name: 'Go Juggle', exact: true }),
    ).toBeVisible()
    const nav = page.getByRole('navigation')
    await expect(nav.getByRole('link', { name: 'Info', exact: true })).toBeVisible()
    await expect(nav.getByRole('link', { name: 'Graph', exact: true })).toBeVisible()
    // Dev is collapsed by default.
    await expect(nav.getByRole('link', { name: 'PLZ Siteswaps' })).toBeHidden()
    await expect(
      page.getByRole('heading', { level: 1, name: 'Go Juggle', exact: true }),
    ).toBeVisible()
  },
)

test('the siteswap tools overview links every tool', async ({ page }) => {
  await page.goto('/apps/siteswap')

  await expect(page.getByRole('heading', { name: 'Siteswap Tools' })).toBeVisible()
  await page.getByRole('link', { name: /Siteswap Generator/ }).click()
  await expect(page).toHaveURL(/\/apps\/generator$/)
})

test('navigation reaches the info page', { tag: '@desktop' }, async ({ page }) => {
  await page.goto('/')

  await (await navLink(page, 'Info')).click()

  await expect(page).toHaveURL(/\/apps\/info$/)
  await expect(page.getByRole('heading', { name: 'Siteswap Info' })).toBeVisible()
})

test('info panel shows data for the default pattern', async ({ page }) => {
  await page.goto('/apps/info')

  // The panel auto-computes info for the default pattern "531" via the
  // local WASM module.
  await expect(page.getByText('531', { exact: true }).first()).toBeVisible()
  await expect(page.getByText('Props', { exact: true })).toBeVisible()
})

test('info panel updates when the pattern changes', async ({ page }) => {
  await page.goto('/apps/info')

  const input = page.getByLabel('Siteswap pattern')
  await input.fill('97531')

  await expect(page.getByText('97531', { exact: true }).first()).toBeVisible()
})

test('generator does not generate before submit', async ({ page }) => {
  await page.goto('/apps/generator')

  await expect(page.getByRole('button', { name: /generate/i })).toBeVisible()
  await expect(page.getByText('Generating patterns…')).toBeHidden()
  await expect(page.getByText(/Found \d+ siteswaps/)).toBeHidden()
})

test('generator returns patterns', async ({ page }) => {
  await page.goto('/apps/generator')

  await page.getByRole('button', { name: /generate/i }).click()

  // Generating can take a while with the default search space.
  await expect(page.getByText(/Found \d+ siteswaps/)).toBeVisible({
    timeout: 30_000,
  })
})

test('an unknown URL shows the not-found page inside the app', async ({ page }) => {
  await page.goto('/no/such/page')

  await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible()
  await expect(page.getByText('404 Not Found: /no/such/page')).toBeVisible()
  // The header and navigation are still there, to go on from.
  await expect(
    page.getByRole('navigation').getByRole('link', { name: 'Info', exact: true }),
  ).toBeVisible()
  await page.getByRole('main').getByRole('link', { name: 'Home' }).click()
  await expect(
    page.getByRole('heading', { level: 1, name: 'Go Juggle', exact: true }),
  ).toBeVisible()
})
