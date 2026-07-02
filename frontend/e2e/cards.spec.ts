import { expect, test } from '@playwright/test'

test('shows enough cards for the default parameters', async ({ page }) => {
  await page.goto('/apps/cards')
  await expect(page.getByRole('heading', { name: 'Juggling Cards' })).toBeVisible()

  // Default is 3 balls, multiplex 1 (classic Ehrenborg-Readdy: b+1 = 4 cards).
  await expect(page.getByText('4 cards for these parameters.')).toBeVisible()
  const cells = page.locator('svg[aria-label^="Card:"]')
  await expect(cells).toHaveCount(4)
})

test('clicking cards builds a sequence and reordering changes the resulting siteswap', async ({ page }) => {
  await page.goto('/apps/cards')

  // With 3 balls, multiplex 1, enumerateCards(3, 1) produces exactly 3 throw
  // cards for arrival (1,1,1), all self-loops (1,1,1) -> (1,1,1) with
  // different continuations: [0,1], [0,2], [1,2] in that DOM order
  // (hand-verified against the actual enumerateCards/siteswapFromCards
  // output). Picking the first two and closing the loop gives "42";
  // swapping their order gives "24" — the reordering must change the
  // resulting notation.
  const throwCells = page.locator('svg[aria-label="Card: 1,1,1 to 1,1,1, throw"]')
  await expect(throwCells).toHaveCount(3)

  await throwCells.nth(0).click()
  await throwCells.nth(1).click()

  // The resulting siteswap is rendered as a SiteswapLink (an <a href="/apps/info?pattern=...">).
  // A plain getByRole('link').filter({ hasText: /^\w+$/ }) also matches the
  // app's "Dashboard" nav link (its text is a single word too), so scope to
  // links that actually point at the info page.
  const link = page.locator('a[href*="/apps/info?pattern="]').first()
  await expect(link).toHaveText('42')

  // Drag the second chip before the first chip.
  const secondChip = page.getByTestId('sequence-chip-1')
  const firstChip = page.getByTestId('sequence-chip-0')
  await secondChip.dragTo(firstChip)

  await expect(page.locator('a[href*="/apps/info?pattern="]').first()).toHaveText('24')
})

test('importing a siteswap shows its card sequence', async ({ page }) => {
  await page.goto('/apps/cards')

  await page.getByLabel('Siteswap pattern to import').fill('3')
  await page.getByRole('button', { name: 'Visualize' }).click()

  // "3" is the classic 3-ball cascade: 3 balls, multiplex 1, one card, period 1.
  await expect(page.getByText('4 cards for these parameters.')).toBeVisible()
  await expect(page.getByTestId('sequence-chip-0')).toBeVisible()
  await expect(page.getByRole('link', { name: '3' })).toBeVisible()
})
