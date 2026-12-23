import { expect, test } from '@playwright/test'

// An account made with a passkey and logged into with it (#543), on
// Chromium's virtual authenticator, which answers the passkey prompts as a
// phone's screen lock would. Needs the database: `make e2e`.
test.skip(!process.env.DATABASE_URL, 'needs the database (make e2e)')

test('an account made with a passkey logs in with it', async ({ page, context }) => {
  const cdp = await context.newCDPSession(page)
  await cdp.send('WebAuthn.enable')
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  })

  await page.goto('/')
  await page.getByRole('banner').getByRole('button', { name: 'Log in' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByText('Create account', { exact: true }).click()
  const stamp = Date.now()
  const email = `passkey-${stamp}@example.com`
  await dialog.getByRole('textbox', { name: /^Email/ }).fill(email)
  await dialog.getByRole('textbox', { name: /^Username/ }).fill(`pk_${stamp}`.slice(0, 20))
  // No password to choose.
  await expect(dialog.getByLabel(/^Password/)).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Create account with a passkey' }).click()

  const me = async () => (await context.request.get('/api/v1/auth/me')).text()
  const signedInAs = async () => {
    const body = (await me()).trim()
    return body ? JSON.parse(body).email : ''
  }
  await expect.poll(signedInAs).toBe(email)

  await context.request.post('/api/v1/auth/logout')
  await page.reload()
  expect((await me()).trim(), 'logged out').toBe('')

  // The log-in form offers the passkey in the email field's autofill, which
  // the virtual authenticator picks at once: logged in without a click.
  await page.getByRole('banner').getByRole('button', { name: 'Log in' }).click()
  await expect.poll(signedInAs).toBe(email)

  // The passkey is listed in the settings, with the sign-in it was used for,
  // and named as the user likes.
  await page.goto('/profile?tab=settings')
  await expect(page.getByText(/^Added .*, last used /)).toBeVisible()
  await page.getByRole('button', { name: 'More actions for Passkey' }).click()
  await page.getByRole('menuitem', { name: 'Rename' }).click()
  const rename = page.getByRole('dialog', { name: 'Rename passkey' })
  await rename.getByRole('textbox', { name: 'Name' }).fill('My phone')
  await rename.getByRole('textbox', { name: 'Name' }).press('Enter')
  await expect(page.getByText('My phone')).toBeVisible()
})
