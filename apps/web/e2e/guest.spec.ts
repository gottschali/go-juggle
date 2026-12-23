import { expect, test } from '@playwright/test'

// A visitor practises without an account, then adds an email (ADR 0004).
// Needs the database: `make e2e`.
test.skip(!process.env.DATABASE_URL, 'needs the database (make e2e)')

test('a guest keeps its practice when it adds an email', async ({ page, context }) => {
  // Signed out, the log itself, empty, with nothing to sign up for (#446).
  await page.goto('/apps/practice-log')
  await expect(page.getByText(/^No account needed/)).toBeVisible()
  expect(
    (await (await context.request.get('/api/v1/auth/me')).text()).trim(),
    'no guest before the first write',
  ).toBe('')

  // The first write, starting a session, starts the guest that keeps it.
  await page.getByRole('button', { name: 'Start session' }).click()
  // A new account is offered the guided tour; on a phone its card covers the
  // bottom of the screen, so decline it.
  await page.getByRole('button', { name: 'Not now' }).click()
  await expect(page.getByRole('button', { name: 'End session' })).toBeVisible()

  const marker = page.getByRole('button', { name: /^Guest: only in this browser/ })
  await expect(marker).toBeVisible()
  await marker.click()
  await page.getByRole('button', { name: 'Keep your practice: add an email' }).click()

  const stamp = Date.now()
  const dialog = page.getByRole('dialog', { name: 'Keep your practice' })
  await dialog.getByRole('textbox', { name: /^Email/ }).fill(`guest-${stamp}@example.com`)
  await dialog.getByRole('textbox', { name: /^Username/ }).fill(`guest_${stamp}`.slice(0, 20))
  // A passkey is the default; passkeys.spec.ts makes one.
  await dialog.getByRole('button', { name: 'Use a password instead' }).click()
  const password = dialog.getByLabel(/^Password/)
  await password.fill('guest-pass-123')
  // Submit with Enter rather than a click on "Keep my practice": on a phone
  // the bottom sheet can end at the screen's edge, and in CI's browser the
  // click's hit test lands on the checkbox above the button and never gets
  // through.
  await expect(dialog.getByRole('button', { name: 'Keep my practice' })).toBeEnabled()
  await password.press('Enter')

  // No longer a guest: the marker goes, the session is still there.
  await expect(marker).toHaveCount(0)
  const sessions = await (await context.request.get('/api/v1/practice-sessions')).json()
  expect(sessions).toHaveLength(1)
  const me = await (await context.request.get('/api/v1/auth/me')).json()
  expect(me.isGuest).toBe(false)
})
