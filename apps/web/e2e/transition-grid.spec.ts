import { expect, test } from '@playwright/test'

test('transition grid panel renders the interactive grid and highlights the default pattern', async ({
  page,
}) => {
  await page.goto('/apps/transition-grid')

  // The interactive table renders its legend and the ground-state marker.
  await expect(page.getByText('ground state')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Start at state 111' })).toBeVisible()

  // The default pattern 531 is highlighted (props match the 3-prop diagram).
  await expect(page.getByText(/Showing the path for/)).toBeVisible()
})

test('walking the corridors discovers a prime siteswap', async ({ page }) => {
  await page.goto('/apps/transition-grid')

  // Start from the ground state, then walk the 531 loop with the arrow keys.
  await page.getByRole('button', { name: 'Start at state 111' }).click()

  // Each press slides to the next junction: down to throw 4, down to throw 5,
  // right to its home, up to throw 3, left home, up to throw 1, left back to ↻.
  for (const key of [
    'ArrowDown',
    'ArrowDown',
    'ArrowRight',
    'ArrowUp',
    'ArrowLeft',
    'ArrowUp',
    'ArrowLeft',
  ]) {
    await page.keyboard.press(key)
  }

  const found = page.getByRole('alert').filter({ hasText: 'Pattern found' })
  await expect(found).toBeVisible()
  await expect(found.getByText('531', { exact: true })).toBeVisible()
  await expect(found.getByText('Prime')).toBeVisible()
})

test('D-pad buttons can walk and reset clears the walk', async ({ page }) => {
  await page.goto('/apps/transition-grid')

  await page.getByRole('button', { name: 'Start at state 111' }).click()
  // One step down is possible from the ground state.
  await page.getByRole('button', { name: 'Move down' }).click()

  await page.getByRole('button', { name: 'Reset' }).click()
  await expect(page.getByRole('button', { name: 'Reset' })).toBeDisabled()
})

test('raw ASCII toggle shows the original text diagram', async ({ page }) => {
  await page.goto('/apps/transition-grid')

  await expect(page.getByText('ground state')).toBeVisible()
  await page.getByLabel('Show raw ASCII').check()

  await expect(page.locator('pre')).toContainText('↻')
  // The interactive legend is gone in raw mode.
  await expect(page.getByText('ground state')).toBeHidden()
})
