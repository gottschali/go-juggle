import { expect, test } from '@playwright/test'

test('matrix picker builds a siteswap and links to the info page', async ({
  page,
}) => {
  await page.goto('/apps/matrix')

  await expect(
    page.getByRole('heading', { name: 'Siteswap Matrix' }),
  ).toBeVisible()

  // Use a 3×3 matrix for a deterministic pick.
  await page.getByLabel('Period').fill('3')

  // Default balls = 3; the main-diagonal cells all hold the value 3
  // (balls - col + row), so picking them yields "333".
  await page.getByRole('button', { name: 'Row 1, column 1, value 3' }).click()
  await page.getByRole('button', { name: 'Row 2, column 2, value 3' }).click()
  await page.getByRole('button', { name: 'Row 3, column 3, value 3' }).click()

  const link = page.getByRole('link', { name: '333', exact: true })
  await expect(link).toBeVisible()
  await expect(link).toHaveAttribute('href', /\/apps\/info\?pattern=333/)

  await link.click()
  await expect(page).toHaveURL(/\/apps\/info\?pattern=333/)
  await expect(
    page.getByRole('heading', { name: 'Siteswap Info' }),
  ).toBeVisible()
  // The info panel seeds its input from the ?pattern query parameter.
  await expect(page.getByLabel('Siteswap pattern')).toHaveValue('333')
})

test('permutation-test view restyles cells but keeps the siteswap', async ({
  page,
}) => {
  await page.goto('/apps/matrix')
  await page.getByLabel('Period').fill('3')

  // Pick the main diagonal -> "333" in the heights view.
  await page.getByRole('button', { name: 'Row 1, column 1, value 3' }).click()
  await page.getByRole('button', { name: 'Row 2, column 2, value 3' }).click()
  await page.getByRole('button', { name: 'Row 3, column 3, value 3' }).click()
  await expect(page.getByRole('link', { name: '333', exact: true })).toBeVisible()

  await page.getByText('Permutation test', { exact: true }).click()

  // The cell values now show the (balls + row - 1) mod period reduction...
  await expect(
    page.getByRole('button', { name: 'Row 1, column 1, value 2' }),
  ).toBeVisible()
  // ...but the selected siteswap is unchanged.
  await expect(page.getByRole('link', { name: '333', exact: true })).toBeVisible()
})
