import { expect, test, type Page } from '@playwright/test'
import { uuidv7 } from '../src/lib/uuid'
import { navLink } from './nav'

// A page's view state is in its URL (doc/adr/0009-url-view-state.md): leaving
// a page and coming back, with the back button or a reload, shows it as it
// was left, scrolled where it was.

test('Siteswap Info keeps its pattern through back and a reload', async ({ page }) => {
  await page.goto('/apps/info')
  const input = page.getByRole('textbox', { name: 'Siteswap pattern' })
  await expect(input).toHaveValue('531')
  await input.fill('97531')
  // The URL follows once typing pauses.
  await expect(page).toHaveURL(/[?&]pattern=97531/)

  await (await navLink(page, 'Generator')).click()
  await expect(page).toHaveURL(/\/apps\/generator/)
  await page.goBack()
  await expect(input).toHaveValue('97531')

  await page.reload()
  await expect(page.getByRole('textbox', { name: 'Siteswap pattern' })).toHaveValue('97531')
})

test('the generator shows its results again on the way back from a pattern', async ({ page }) => {
  await page.goto('/apps/generator?period=1-3')
  await page.getByRole('button', { name: /generate patterns/i }).click()
  await expect(page.getByText(/Found \d+ siteswaps/)).toBeVisible({ timeout: 30_000 })

  await page.getByRole('textbox', { name: 'Filter by notation' }).fill('531')
  await expect(page).toHaveURL(/[?&]q=531/)
  const count = page.getByText(/Found \d+ of \d+ siteswaps/)
  const found = await count.textContent()

  await page.getByRole('link', { name: '531', exact: true }).first().click()
  await expect(page).toHaveURL(/\/apps\/info\?pattern=531/)
  await page.goBack()

  // The same results, filtered the same way, without searching again.
  await expect(page.getByRole('textbox', { name: 'Filter by notation' })).toHaveValue('531')
  await expect(count).toHaveText(found!)
})

test('the fitted graph keeps its sync mode on reload', async ({ page }) => {
  await page.goto('/apps/graph?pattern=%284%2C4%29')
  const sync = page.getByRole('switch', { name: 'Sync' })
  // The pattern's analysis waits in the wasm worker's queue behind the default
  // graph, which takes a while on a cold start.
  await expect(sync).toBeChecked({ timeout: 20_000 })
  await expect(page).toHaveURL(/[?&]height=4(?:&|$)/)

  await page.reload()
  await expect(sync).toBeChecked()
})

test('the matrix opens safely with zero balls and an invalid period', async ({ page }) => {
  await page.goto('/apps/matrix?props=0&period=4294967296')
  await expect(page.getByLabel('Balls', { exact: true })).toHaveValue('0')
  await expect(page.getByLabel('Period', { exact: true })).toHaveValue('5')
})

test('a legacy generator link with must alone leaves other heights included', async ({ page }) => {
  await page.goto('/apps/generator?must=4')
  await page.getByRole('button', { name: /^Filters/ }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('button', { name: /^Height 4: must include,/ })).toBeVisible()
  await expect(dialog.getByRole('button', { name: /^Height 0: include,/ })).toBeVisible()
  await expect(dialog.getByRole('button', { name: /^Height 2: include,/ })).toBeVisible()
})

async function scrollY(page: Page) {
  return page.evaluate<number>('window.scrollY')
}

// The table layout; the phone gets cards.
test('back returns to where the page was scrolled', { tag: '@desktop' }, async ({ page }) => {
  await page.goto('/apps/plz?size=300')
  const rows = page.locator('tbody tr')
  await expect(rows.nth(200)).toBeVisible({ timeout: 20_000 })

  const row = rows.nth(200)
  await row.scrollIntoViewIfNeeded()
  const before = await scrollY(page)
  expect(before).toBeGreaterThan(1000)

  await row.locator('a').first().click()
  await expect(page).toHaveURL(/\/apps\/info\?pattern=/)
  // A new page opens at its top.
  await expect(page.getByRole('textbox', { name: 'Siteswap pattern' })).toBeVisible({
    timeout: 20_000,
  })
  await expect.poll(() => scrollY(page)).toBe(0)

  await page.goBack()
  await expect(rows.nth(200)).toBeVisible()
  await expect.poll(() => scrollY(page)).toBeGreaterThan(before - 50)
  expect(await scrollY(page)).toBeLessThan(before + 50)
})

test('the PLZ page keeps its search and view', async ({ page }) => {
  await page.goto('/apps/plz')
  await page.getByLabel('Search').fill('Bern')
  await page.getByText('By siteswap').click()
  await expect(page).toHaveURL(/[?&]q=Bern/)
  await expect(page).toHaveURL(/[?&]view=siteswap/)

  await page.reload()
  await expect(page.getByLabel('Search')).toHaveValue('Bern')
  await expect(page.getByRole('radio', { name: 'By siteswap' })).toBeChecked()
})

test.describe('with an account', () => {
  // The trick library needs the database: `make e2e`.
  test.skip(!process.env.DATABASE_URL, 'needs the database (make e2e)')

  // The table layout; the phone gets cards.
  test(
    'the trick library keeps its filters and sort on the way back from a trick',
    { tag: '@desktop' },
    async ({ page, context }) => {
      const stamp = Date.now()
      const registered = await context.request.post('/api/v1/auth/register', {
        data: {
          email: `url-state-${stamp}@example.com`,
          username: `urlstate_${stamp}`.slice(0, 20),
          password: 'url-state-pass-123',
        },
      })
      expect(registered.ok()).toBe(true)
      for (const [name, siteswap] of [
        ['Cascade', '3'],
        ['Shower', '51'],
        ['Box', '(4,2x)(2x,4)'],
      ]) {
        const created = await context.request.post('/api/v1/tricks', {
          data: { id: uuidv7(), name, siteswap },
        })
        expect(created.ok()).toBe(true)
      }

      await page.goto('/apps/tricks')
      // A new account is offered the guided tour; decline it.
      await page.getByRole('button', { name: 'Not now' }).click()
      const rows = page.locator('tbody tr')
      await expect(rows).toHaveCount(3)

      await page.getByRole('textbox', { name: 'Search' }).fill('s')
      await page.getByRole('button', { name: 'Name' }).click() // descending
      await expect(page).toHaveURL(/[?&]q=s/)
      await expect(page).toHaveURL(/[?&]sort=-name/)
      await expect(rows).toHaveCount(2)
      await expect(rows.first()).toContainText('Shower')

      await rows.first().getByRole('link', { name: 'Shower' }).click()
      await expect(page.getByRole('heading', { name: 'Shower' })).toBeVisible()
      await page.goBack()

      await expect(page.getByRole('textbox', { name: 'Search' })).toHaveValue('s')
      await expect(rows).toHaveCount(2)
      await expect(rows.first()).toContainText('Shower')
    },
  )
})
