import { expect, test, type Page } from '@playwright/test'

/** The page's window, which this Node-side file has no DOM types for. */
interface PageWindow {
  dispatchEvent(event: unknown): boolean
  KeyboardEvent: new (type: string, init: { key: string }) => unknown
}

/**
 * Keys a run in time: the first key at once, each later key in the middle of
 * its beat's window. Done inside the page so real-time jitter between the
 * test and the browser can't push a key into the wrong beat.
 */
async function playKeys(page: Page, keys: string, beatMs: number) {
  await page.evaluate(
    ([sequence, ms]) =>
      new Promise<void>((resolve) => {
        const win = globalThis as unknown as PageWindow
        const press = (key: string) => win.dispatchEvent(new win.KeyboardEvent('keydown', { key }))
        press(sequence[0])
        for (let i = 1; i < sequence.length; i++)
          setTimeout(() => press(sequence[i]), (i - 0.5) * ms)
        setTimeout(resolve, sequence.length * ms - ms / 2)
      }),
    [keys, beatMs] as const,
  )
}

test(
  'the old trainer link opens the game on its pattern',
  { tag: '@desktop' },
  async ({ page }) => {
    await page.goto('/apps/trainer?pattern=531')

    await expect(page).toHaveURL(/\/apps\/game\?pattern=531/)
    await expect(page.getByLabel('Siteswap pattern')).toHaveValue('531')
    await expect(page.getByText('Press a key to start')).toBeVisible()
  },
)

test('a pattern keyed in time is played to the end', { tag: '@desktop' }, async ({ page }) => {
  await page.goto('/apps/game?pattern=531531')
  await expect(page.getByText('Press a key to start')).toBeVisible()

  // Without the loop, the run ends with the pattern. A beat of 0.5 s keeps it short but leaves
  // room for a busy machine.
  await page.getByLabel('Loop for ever').setChecked(false, { force: true })
  await page.getByRole('slider', { name: 'Seconds per throw' }).focus()
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowLeft') // 0.7 s to 0.5 s
  await playKeys(page, '531531', 500)

  await expect(page.getByText('You played the whole pattern.')).toBeVisible()
  await expect(page.getByText('Game over')).toHaveCount(0)
})

test('a wrong key ends the run and Enter starts over', { tag: '@desktop' }, async ({ page }) => {
  await page.goto('/apps/game?pattern=531')
  await expect(page.getByText('Press a key to start')).toBeVisible()

  await page.keyboard.press('2')
  // The game over is a banner on the stage (and a status for screen readers).
  await expect(page.getByText(/^Wrong throw\./)).toBeVisible()

  await page.keyboard.press('Enter')
  await expect(page.getByText('Press a key to start')).toBeVisible()
})

test('freestyle lists the patterns you close', { tag: '@desktop' }, async ({ page }) => {
  await page.goto('/apps/game')
  await page.getByText('Freestyle', { exact: true }).click()
  await expect(page).toHaveURL(/\/apps\/game\/freestyle$/)
  await expect(page.getByText('Press a key to start')).toBeVisible()

  await page.getByRole('slider', { name: 'Seconds per throw' }).focus()
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowLeft') // 0.7 s to 0.5 s
  await playKeys(page, '333531', 500)

  await expect(page.getByRole('link', { name: '3', exact: true })).toBeVisible()
})

test('an invalid pattern asks for a valid one', { tag: '@desktop' }, async ({ page }) => {
  await page.goto('/apps/game')
  await page.getByText('Pattern', { exact: true }).click()

  await page.getByLabel('Siteswap pattern').fill('32') // average 2.5: not a siteswap
  await expect(page.getByText('Enter a valid vanilla siteswap')).toBeVisible()

  await page.getByLabel('Siteswap pattern').fill('531')
  await expect(page.getByText('Press a key to start')).toBeVisible()
})
