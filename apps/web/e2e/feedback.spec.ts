import { expect, test } from '@playwright/test'

// Stored in the database: `make e2e-db` (and CI's e2e job) set DATABASE_URL.
test.skip(!process.env.DATABASE_URL, 'needs the database (make e2e-db)')

test('a visitor sends feedback from the about page', async ({ page }) => {
  await page.goto('/about')

  const form = page.locator('#feedback')
  await expect(form.getByRole('heading', { name: 'Send feedback' })).toBeVisible()
  await form.getByLabel(/Your feedback/).fill('Sent by the e2e test')
  await form.getByLabel('Your email').fill('e2e@example.com')
  const sent = page.waitForResponse(
    (r) => r.url().endsWith('/api/v1/feedback') && r.request().method() === 'POST',
  )
  await form.getByRole('button', { name: 'Send feedback' }).click()
  expect((await sent).status()).toBe(204)
  await expect(form.getByText("Thanks, it's on its way")).toBeVisible()
})

test('the help index ends with the feedback form', async ({ page }) => {
  await page.goto('/help')
  await expect(
    page.locator('#feedback').getByRole('button', { name: 'Send feedback' }),
  ).toBeVisible()
})
