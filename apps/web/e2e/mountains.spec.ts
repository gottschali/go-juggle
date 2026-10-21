import { expect, test } from '@playwright/test'

// A table row on a wide screen, a card on a phone (ResponsiveDataTable).
const ROWS = 'tbody tr, [data-card]'

// A 1x1 transparent PNG, served instead of real OSM tiles so the test is
// deterministic and runs offline.
const TILE_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
)

test.beforeEach(async ({ page }) => {
  await page.route('https://*.tile.openstreetmap.org/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: TILE_PNG }),
  )
  await page.goto('/apps/mountains')
})

test('shows every mountain on the map and in the table', async ({ page }) => {
  await expect(page.getByRole('heading', { name: 'Mountain Siteswaps' })).toBeVisible()
  await expect(page.getByText(/\d+ of the mountains in/)).toBeVisible({ timeout: 20000 })

  // The lazy-loaded leaflet chunk compiles on first request in dev.
  await expect(page.locator('.leaflet-container')).toBeVisible({ timeout: 20000 })
  const rows = page.locator(ROWS)
  await expect(page.locator('.mountain-marker')).toHaveCount(await rows.count())

  // Bachtel is 1115 m high: the height links to its Info page, and its
  // thumbnail to the full picture.
  const bachtel = rows.filter({ hasText: 'Bachtel' })
  await expect(bachtel.getByRole('link', { name: '1115', exact: true })).toHaveAttribute(
    'href',
    /\/apps\/info\?pattern=1115/,
  )
  // Lazy-loaded below the fold, so check where it points rather than that it shows.
  await expect(bachtel.getByRole('img', { name: 'Bachtel' })).toHaveAttribute(
    'src',
    /mountains\/bachtel\.jpg$/,
  )
  await expect(bachtel.locator('a[href*="commons.wikimedia.org"]')).toHaveCount(1)
})

test('search filters the map and the table', async ({ page }) => {
  const rows = page.locator(ROWS)
  await expect(rows.first()).toBeVisible({ timeout: 20000 })
  await page.getByLabel('Search').fill('piz')
  await expect(rows).toHaveCount(2)
  await expect(page.locator('.mountain-marker')).toHaveCount(2)
})
