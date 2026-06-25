import { expect, test } from '@playwright/test'

const currentChip = '[aria-current="true"]'

test('trainer renders the reel for the default pattern without any API call', async ({
  page,
}) => {
  const apiRequests: string[] = []
  page.on('request', (request) => {
    if (request.url().includes('/api/v1/')) {
      apiRequests.push(request.url())
    }
  })

  await page.goto('/apps/trainer')

  await expect(page.getByLabel('Siteswap pattern')).toHaveValue('97531')
  // The first throw of 97531 is highlighted as the current beat.
  await expect(page.locator(currentChip)).toHaveText('9')
  await expect(page.getByText('0.25 s/beat · 240 BPM')).toBeVisible()

  // Parsing is fully client-side: the trainer must not hit the backend.
  expect(apiRequests).toHaveLength(0)
})

test('play advances the reel and reset returns to the start', async ({
  page,
}) => {
  await page.goto('/apps/trainer')

  await expect(page.locator(currentChip)).toHaveText('9')

  await page.getByRole('button', { name: 'Play' }).click()
  // The current beat moves off the first throw as the reel slides.
  await expect(page.locator(currentChip)).not.toHaveText('9')
  await page.getByRole('button', { name: 'Pause' }).click()

  await page.getByRole('button', { name: 'Reset to start' }).click()
  await expect(
    page.getByRole('button', { name: 'Jump to beat 1' }),
  ).toHaveAttribute('aria-current', 'true')
})

test('clicking a throw in the strip jumps to that beat', async ({ page }) => {
  await page.goto('/apps/trainer')

  // Beat 3 of 97531 is the throw "5".
  await page.getByRole('button', { name: 'Jump to beat 3' }).click()

  await expect(
    page.getByRole('button', { name: 'Jump to beat 3' }),
  ).toHaveAttribute('aria-current', 'true')
  await expect(page.locator(currentChip)).toHaveText('5')
})

test('the speed slider updates the beat duration and BPM label', async ({
  page,
}) => {
  await page.goto('/apps/trainer')

  await expect(page.getByText('0.25 s/beat · 240 BPM')).toBeVisible()

  // End jumps a Mantine slider to its maximum (the slowest tempo).
  await page.getByRole('slider', { name: 'Beat duration' }).focus()
  await page.keyboard.press('End')

  await expect(page.getByText('1.00 s/beat · 60 BPM')).toBeVisible()
})

test('an invalid pattern shows a warning and hides the reel', async ({
  page,
}) => {
  await page.goto('/apps/trainer')

  const input = page.getByLabel('Siteswap pattern')
  await input.fill('32') // average 2.5 — not a valid siteswap

  await expect(
    page.getByText('Enter a valid siteswap pattern to start practising.'),
  ).toBeVisible()
  await expect(page.getByLabel('Invalid siteswap')).toBeVisible()

  // Fixing the pattern brings the reel back.
  await input.fill('531')
  await expect(page.locator(currentChip)).toHaveText('5')
})
