import { expect, test, type Page } from '@playwright/test'

// A 1x1 transparent PNG, served instead of real OSM tiles so the tests
// are deterministic and run offline.
const TILE_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
)

async function stubExternalNetwork(page: Page) {
  await page.route('https://*.tile.openstreetmap.org/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: TILE_PNG }),
  )
  await page.route('https://api3.geo.admin.ch/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        results: [{ attrs: { label: '<b>Bern</b>', lat: 46.948, lon: 7.447 } }],
      }),
    }),
  )
}

test.beforeEach(async ({ page }) => {
  await stubExternalNetwork(page)
  await page.goto('/apps/plz')
})

test('page shows stats, map markers and the table', async ({ page }) => {
  await expect(page.getByRole('heading', { name: 'PLZ Siteswaps' })).toBeVisible()

  // top-level stats: N postal codes found
  await expect(page.getByText(/\d{3} postal codes are valid siteswaps/)).toBeVisible()

  // the map renders with custom divIcon markers (generous timeout: the
  // lazy-loaded leaflet chunk compiles on first request in dev)
  await expect(page.locator('.leaflet-container')).toBeVisible({ timeout: 20000 })
  await expect(page.locator('.plz-marker').nth(100)).toBeAttached()

  // the table lists every postal code as a link to the info page
  const gollion = page.getByRole('link', { name: '1124', exact: true })
  await expect(gollion).toBeVisible()
  await expect(gollion).toHaveAttribute('href', /\/apps\/info\?pattern=1124/)
})

test('the challenge needs an account, and completion is no longer clicked in', async ({ page }) => {
  // Without a session there is no challenge project to read completion
  // from: the page offers to log in, and has no completion checkboxes.
  await expect(page.getByRole('button', { name: 'Log in to take the challenge' })).toBeVisible()
  await expect(page.getByRole('link', { name: '1124', exact: true })).toBeVisible({
    timeout: 20000,
  })
  await expect(page.getByRole('checkbox')).toHaveCount(0)
})

test('search filters the table and sorting flips the order', async ({ page, isMobile }) => {
  test.skip(isMobile, 'the table layout; the phone gets cards, tested below')
  // wait for the dataset to arrive before counting rows
  await expect(page.getByRole('link', { name: '1115', exact: true })).toBeVisible({
    timeout: 20000,
  })
  const rows = page.locator('tbody tr')
  // the table is paginated, so only the first page of rows is rendered
  const initialCount = await rows.count()
  expect(initialCount).toBeGreaterThan(20)

  await page.getByLabel('Search').fill('Gollion')
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('Gollion')

  await page.getByLabel('Search').clear()
  await expect(rows).toHaveCount(initialCount)

  // default sort is PLZ ascending; clicking the header flips it
  const firstPlz = await rows.first().locator('a').first().textContent()
  await page.getByRole('button', { name: 'PLZ' }).click()
  const flippedPlz = await rows.first().locator('a').first().textContent()
  expect(Number(flippedPlz)).toBeGreaterThan(Number(firstPlz))
})

test('grouping by siteswap collects rotations and expands to the places', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'the table layout; the phone gets cards, tested below')
  await page.getByText('By siteswap', { exact: true }).click()

  // 4112 is shared by several places (Flüh, Gollion, Puplinge, ...);
  // search first so the group is on the visible table page
  await page.getByLabel('Search').fill('4112')
  const groupRow = page.locator('tbody tr', { hasText: '4112' }).first()
  await expect(groupRow).toBeVisible()
  const places = Number(await groupRow.locator('td').nth(2).textContent())
  expect(places).toBeGreaterThan(1)

  // expanding the group lists the member postal codes
  await groupRow.click()
  await expect(page.getByRole('link', { name: '1124', exact: true })).toBeVisible()
})

test.describe('on a phone', () => {
  test.skip(({ isMobile }) => !isMobile, 'the card layout')

  test('search narrows the cards', async ({ page }) => {
    await expect(page.getByRole('link', { name: '1115', exact: true })).toBeVisible({
      timeout: 20000,
    })
    await page.getByLabel('Search').fill('Gollion')
    const cards = page.locator('[data-card]')
    await expect(cards).toHaveCount(1)
    await expect(cards.first()).toContainText('Gollion')
  })

  test('a siteswap card expands to its places', async ({ page }) => {
    await page.getByText('By siteswap', { exact: true }).click()
    await page.getByLabel('Search').fill('4112')
    const card = page.locator('[data-card]', { hasText: '4112' }).first()
    await expect(card).toContainText(/\d+ places/)
    await card.getByRole('button', { name: 'Show more' }).click()
    await expect(card.getByRole('link', { name: '1124', exact: true })).toBeVisible()
  })
})
