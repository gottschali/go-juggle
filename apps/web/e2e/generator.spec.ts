import { expect, test, type Page } from '@playwright/test'

// The search itself is covered by smoke.spec.ts; these cover the controls
// wrapped around it - the cap that keeps a runaway search from filling the
// page, and the paging that keeps a big result set renderable. The limit
// lives in the Filters dialog.

async function openFilters(page: Page) {
  await page.getByRole('button', { name: /^Filters/ }).click()
  await expect(page.getByRole('dialog', { name: 'Generator filters' })).toBeVisible()
}

test('generator caps and pages its results', async ({ page }) => {
  await page.goto('/apps/generator')

  await openFilters(page)
  await expect(page.getByRole('combobox', { name: 'Result limit' })).toHaveValue('10 000')
  await page.keyboard.press('Escape')

  await page.getByRole('button', { name: /generate patterns/i }).click()

  // Generating can take a while with the default search space.
  await expect(page.getByText(/Found \d+ siteswaps/)).toBeVisible({ timeout: 30_000 })

  await expect(page.getByText(/Showing 1–\d+ of \d+/)).toBeVisible()
  await expect(page.getByRole('combobox', { name: 'Results per page' })).toHaveValue('50 / page')
})

test('the result limit survives a reload', async ({ page }) => {
  await page.goto('/apps/generator?props=3&height=0-8&period=1-5&limit=1000')

  await openFilters(page)
  await expect(page.getByRole('combobox', { name: 'Result limit' })).toHaveValue('1 000')
})
