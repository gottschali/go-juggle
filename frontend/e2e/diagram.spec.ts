import { expect, test } from '@playwright/test'

test('diagram panel renders the interactive grid and highlights the default pattern', async ({
  page,
}) => {
  await page.goto('/apps/diagram')

  // The interactive table renders its legend and the ground-state marker.
  await expect(page.getByText('ground state')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Start at state 111' })).toBeVisible()

  // The default pattern 531 is highlighted (props match the 3-prop diagram).
  await expect(page.getByText(/Showing the path for/)).toBeVisible()
})

test('walking the corridors discovers a prime siteswap', async ({ page }) => {
  await page.goto('/apps/diagram')

  // Start from the ground state, then walk the 531 loop with the arrow keys.
  await page.getByRole('button', { name: 'Start at state 111' }).click()

  const press = async (key: string, times: number) => {
    for (let i = 0; i < times; i += 1) {
      await page.keyboard.press(key)
    }
  }
  await press('ArrowDown', 4)
  await press('ArrowRight', 4)
  await press('ArrowUp', 2)
  await press('ArrowLeft', 2)
  await press('ArrowUp', 2)
  await press('ArrowLeft', 2)

  const found = page.getByRole('alert').filter({ hasText: 'Pattern found' })
  await expect(found).toBeVisible()
  await expect(found.getByText('531', { exact: true })).toBeVisible()
  await expect(found.getByText('Prime')).toBeVisible()
})

test('D-pad buttons can walk and reset clears the walk', async ({ page }) => {
  await page.goto('/apps/diagram')

  await page.getByRole('button', { name: 'Start at state 111' }).click()
  // One step down is possible from the ground state.
  await page.getByRole('button', { name: 'Move down' }).click()

  await page.getByRole('button', { name: 'Reset' }).click()
  await expect(page.getByRole('button', { name: 'Reset' })).toBeDisabled()
})

test('raw ASCII toggle shows the original text diagram', async ({ page }) => {
  await page.goto('/apps/diagram')

  await expect(page.getByText('ground state')).toBeVisible()
  await page.getByLabel('Show raw ASCII').check()

  await expect(page.locator('pre')).toContainText('↻')
  // The interactive legend is gone in raw mode.
  await expect(page.getByText('ground state')).toBeHidden()
})
