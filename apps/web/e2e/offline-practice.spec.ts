import { expect, type Page, test } from '@playwright/test'

// A session ended with no connection is stored on the device and sent when
// the connection is back (ADR 0004). Needs the database: `make e2e`.
test.skip(!process.env.DATABASE_URL, 'needs the database (make e2e)')

// Cuts or restores the connection, and says so to the page. Chromium takes a
// machine without a network, such as a sandbox, for offline all the time.
async function setOnline(page: Page, online: boolean) {
  await page.context().setOffline(!online)
  await page.evaluate((online) => {
    Object.defineProperty(navigator, 'onLine', { value: online, configurable: true })
    window.dispatchEvent(new Event(online ? 'online' : 'offline'))
  }, online)
}

test('a session ended offline syncs when the connection returns', async ({ page, context }) => {
  const stamp = Date.now()
  const registered = await context.request.post('/api/v1/auth/register', {
    data: {
      email: `offline-${stamp}@example.com`,
      username: `offline_${stamp}`.slice(0, 20),
      password: 'offline-pass-123',
    },
  })
  expect(registered.ok()).toBe(true)

  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true })
  })
  await page.goto('/apps/practice-log')
  await page.getByRole('button', { name: 'Start session' }).click()
  await expect(page.getByRole('button', { name: 'End session' })).toBeVisible()
  // Nothing waits to be synced while online.
  await expect(page.getByRole('button', { name: /^Sync:/ })).toHaveCount(0)

  await setOnline(page, false)
  await page.getByRole('button', { name: 'End session' }).click()
  await expect(page.getByRole('button', { name: /^Sync: Offline, 1 to sync/ })).toBeVisible()
  // The session reads as ended at once, from the stored write.
  await expect(page.getByText('still running')).toHaveCount(0)

  await setOnline(page, true)
  await expect(page.getByRole('button', { name: /^Sync:/ })).toHaveCount(0, { timeout: 30_000 })
  const sessions = await (await context.request.get('/api/v1/practice-sessions')).json()
  expect(sessions).toHaveLength(1)
  expect(sessions[0].endedAt).not.toBeNull()
})
