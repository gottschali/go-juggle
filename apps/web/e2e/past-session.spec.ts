import { expect, test } from '@playwright/test'
import { publicProfileHref } from '../src/lib/routes'
import { uuidv7 } from '../src/lib/uuid'

test.skip(!process.env.DATABASE_URL, 'needs the database (make e2e)')

test('records an empty past session with a pin and edits its private link', async ({
  page,
  browser,
  context,
  isMobile,
}) => {
  if (isMobile) await page.setViewportSize({ width: 375, height: 812 })
  const stamp = uuidv7().slice(-10)
  const username = `past_${stamp}`
  const registered = await context.request.post('/api/v1/auth/register', {
    data: {
      email: `past-${stamp}@example.com`,
      username,
      password: 'past-session-pass-123',
    },
  })
  expect(registered.ok()).toBe(true)

  await page.goto('/profile')
  await page.getByRole('button', { name: 'Not now' }).click()
  await expect(page.getByRole('heading', { name: 'Practice map' })).toBeVisible()
  await page.getByRole('button', { name: 'Add a past session' }).click()
  const modal = page.getByRole('dialog', { name: 'Add a past session' })
  await modal.getByLabel('Started').fill('2026-10-18T11:27')
  await expect(modal.getByLabel('Ended')).toHaveValue('2026-10-18T13:27')
  await modal.getByLabel('Ended').fill('2026-10-18T12:00')
  await modal.getByLabel('Started').fill('2026-10-18T11:26')
  await expect(modal.getByLabel('Ended')).toHaveValue('2026-10-18T12:00')
  await modal.getByLabel('Started').fill('2026-10-18T11:27')
  await modal.getByLabel('Location').fill('Convention hall')
  await modal.getByLabel('Notes').fill('First visit')
  await modal.getByLabel('Map tag').fill('Conventions')
  await modal.getByRole('button', { name: 'Add map pin' }).click()
  await modal.locator('.leaflet-container').click()
  const removePin = modal.getByRole('button', { name: 'Remove pin' })
  await removePin.click()
  await expect(removePin).toHaveCount(0)
  await modal.locator('.leaflet-container').click()
  await expect(removePin).toBeVisible()
  await modal.getByRole('button', { name: 'Save session' }).click()

  await expect(page).toHaveURL(/\/apps\/practice-log\/sessions\//)
  await expect(page.getByRole('heading', { name: /^Sun/ })).toBeVisible()
  await expect(page.getByText('No logs yet.')).toBeVisible()
  await expect(page.getByText(/New logs added here will be dated Sun/)).toBeVisible()
  await expect(page.getByLabel('Notes')).toHaveValue('First visit')
  await expect(page.getByRole('button', { name: 'View map pin for Convention hall' })).toBeVisible()

  await page.getByRole('button', { name: 'More actions for this session' }).click()
  await page.getByRole('menuitem', { name: 'Edit session' }).click()
  await expect(page.getByLabel('Map tag')).toHaveValue('Conventions')
  await page
    .getByRole('textbox', { name: 'Photo or video link' })
    .fill('https://example.com/convention')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('link', { name: 'View photo or video' })).toBeVisible()

  await page.reload()
  await expect(page.getByRole('link', { name: 'View photo or video' })).toHaveAttribute(
    'href',
    'https://example.com/convention',
  )
  const response = await context.request.get('/api/v1/profile/map')
  expect(response.ok()).toBe(true)
  expect(await response.json()).toEqual([
    expect.objectContaining({ mapTag: 'Conventions', linkUrl: 'https://example.com/convention' }),
  ])

  await page.goto('/profile')
  await page.locator('.leaflet-interactive').click()
  await expect(page.getByRole('link', { name: 'View photo or video' })).toBeVisible()

  await page.getByRole('tab', { name: 'Logs', exact: true }).click()
  await page.getByRole('button', { name: 'Add a past session' }).click()
  await modal.getByRole('button', { name: 'Add map pin' }).click()
  const regionalTile = modal.locator('img.leaflet-tile').first()
  await expect(regionalTile).toHaveAttribute('src', /tile\.openstreetmap\.org\/[5-9]\//)
  await modal.getByRole('button', { name: 'Cancel' }).click()

  const published = await context.request.put('/api/v1/profile/visibility', {
    data: { public: true },
  })
  expect(published.ok()).toBe(true)
  await page.goto(publicProfileHref(username))
  await expect(page.getByRole('link', { name: 'Open profile settings' })).toBeVisible()

  const visitor = await browser.newPage()
  try {
    await visitor.goto(page.url())
    await expect(visitor.getByRole('heading', { name: username })).toBeVisible()
    await expect(visitor.getByRole('heading', { name: 'Practice map' })).toHaveCount(0)
  } finally {
    await visitor.close()
  }
})
