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

  // top-level stats: nothing completed yet, N postal codes found
  await expect(page.getByTestId('plz-completion')).toHaveText(/0 \/ \d{3} completed \(0%\)/)

  // the map renders with custom divIcon markers (generous timeout: the
  // lazy-loaded leaflet chunk compiles on first request in dev)
  await expect(page.locator('.leaflet-container')).toBeVisible({ timeout: 20000 })
  await expect(page.locator('.plz-marker').nth(100)).toBeAttached()

  // the table lists every postal code as a link to the info page
  const gollion = page.getByRole('link', { name: '1124' })
  await expect(gollion).toBeVisible()
  await expect(gollion).toHaveAttribute('href', /\/apps\/info\?pattern=1124/)
})

test('completion toggled in the table updates stats and survives a reload', async ({
  page,
}) => {
  const checkbox = page.getByLabel('Completed 1124')
  await checkbox.check()
  await expect(page.getByTestId('plz-completion')).toHaveText(/1 \/ \d{3}/)

  await page.reload()
  await expect(page.getByLabel('Completed 1124')).toBeChecked()
  await expect(page.getByTestId('plz-completion')).toHaveText(/1 \/ \d{3}/)
})

test('completion toggled in a marker popup syncs with the table', async ({ page }) => {
  // narrow the map down to a single marker
  await page.getByLabel('Search').fill('Gollion')
  await expect(page.locator('.plz-marker')).toHaveCount(1)

  await page.locator('.plz-marker').click()
  const popupSwitch = page.getByLabel('Completed', { exact: true })
  await expect(popupSwitch).toBeVisible()
  await popupSwitch.click()

  await expect(page.getByLabel('Completed 1124')).toBeChecked()
  await expect(page.getByTestId('plz-completion')).toHaveText(/1 \/ \d{3}/)
})

test('search filters the table and sorting flips the order', async ({ page }) => {
  // wait for the dataset to arrive before counting rows
  await expect(page.getByRole('link', { name: '1115' })).toBeVisible({ timeout: 20000 })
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
}) => {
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
  await expect(page.getByRole('link', { name: '1124' })).toBeVisible()
})

test('location filter narrows the list to a radius', async ({ page }) => {
  await page.getByLabel('Filter by location').fill('Bern')
  await page.getByRole('option', { name: 'Bern' }).click()

  // stats show a reduced "shown" count and the map zooms in
  await expect(page.getByText(/\(\d+ shown\)/)).toBeVisible()
  const rows = page.locator('tbody tr')
  const shown = await rows.count()
  expect(shown).toBeGreaterThan(0)
  expect(shown).toBeLessThan(100)

  // clearing restores the full list
  await page.getByLabel('Clear location filter').click()
  await expect(page.getByText(/\(\d+ shown\)/)).toBeHidden()
})
