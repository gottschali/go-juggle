import { expect, test } from '@playwright/test'

test('shows enough cards for the default parameters', async ({ page }) => {
  await page.goto('/apps/cards')
  await expect(page.getByRole('heading', { name: 'Juggling Cards' })).toBeVisible()

  // Default is 3 balls, multiplex 1 (classic Ehrenborg-Readdy: b+1 = 4 cards).
  await expect(page.getByText('4 cards for these parameters.')).toBeVisible()
  const cells = page.locator('svg[aria-label^="Card:"]')
  await expect(cells).toHaveCount(4)
})

test('clicking cards builds a sequence and reordering changes the resulting siteswap', async ({
  page,
}) => {
  await page.goto('/apps/cards')

  // With 3 balls, multiplex 1, enumerateCards(3, 1) produces exactly 3 throw
  // cards for arrival (1,1,1), all self-loops (1,1,1) -> (1,1,1) with
  // different continuations: [0,1], [0,2], [1,2] in that DOM order
  // (hand-verified against the actual enumerateCards/siteswapFromCards
  // output). Picking the first two and closing the loop gives "42";
  // swapping their order gives "24" - the reordering must change the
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

  // Drag the second chip before the first chip. We can't use Locator.dragTo()
  // here: it fires a single mouse.move() from source to target followed
  // immediately by mouse.up(), which is too fast for @dnd-kit's PointerSensor
  // to register any intermediate pointermove events before the drop - its
  // collision detection never gets a chance to update away from the drag's
  // starting position, so the reorder silently no-ops. A manual gesture with
  // a stepped move and a short pause before releasing gives it time to catch up.
  const secondChip = page.getByTestId('sequence-chip-1')
  const firstChip = page.getByTestId('sequence-chip-0')
  // Scroll both into view first so the coordinates we measure below stay
  // valid for the whole gesture (a scroll mid-drag would invalidate them).
  await secondChip.scrollIntoViewIfNeeded()
  const from = (await secondChip.boundingBox())!
  const to = (await firstChip.boundingBox())!
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2 - 10, { steps: 5 })
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 20 })
  await page.waitForTimeout(300)
  await page.mouse.up()

  await expect(page.locator('a[href*="/apps/info?pattern="]').first()).toHaveText('24')
})

test('importing a siteswap shows its card sequence', async ({ page }) => {
  await page.goto('/apps/cards')

  await page.getByLabel('Siteswap pattern to import').fill('3')
  await page.getByRole('button', { name: 'Visualize' }).click()

  // "3" is the classic 3-ball cascade: 3 balls, multiplex 1, one card, period 1.
  await expect(page.getByText('4 cards for these parameters.')).toBeVisible()
  await expect(page.getByTestId('sequence-chip-0')).toBeVisible()
  await expect(page.getByRole('link', { name: '3', exact: true })).toBeVisible()
})
