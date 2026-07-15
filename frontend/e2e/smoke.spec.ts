import { expect, test } from '@playwright/test'

test('dashboard renders the app shell and mini app cards', async ({ page }) => {
  await page.goto('/')

  await expect(page).toHaveTitle('Go Juggle')
  await expect(
    page.getByRole('heading', { name: 'Go Juggle', exact: true }),
  ).toBeVisible()
  await expect(page.getByRole('link', { name: 'Siteswap Info' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Siteswap Graph' })).toBeVisible()
})

test('navigation reaches the info page', async ({ page }) => {
  await page.goto('/')

  await page.getByRole('link', { name: 'Siteswap Info' }).click()

  await expect(page).toHaveURL(/\/apps\/info$/)
  await expect(
    page.getByRole('heading', { name: 'Siteswap Info' }),
  ).toBeVisible()
})

test('info panel shows data for the default pattern', async ({
  page,
}) => {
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
