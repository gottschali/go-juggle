import type { Page } from '@playwright/test'

/**
 * A link in the app's navbar. On a phone the navbar is a drawer behind the
 * burger, so it is opened first; on a desktop it is always there.
 */
export async function navLink(page: Page, name: string) {
  const burger = page.getByRole('button', { name: 'Toggle navigation' })
  if (await burger.isVisible()) await burger.click()
  return page.getByRole('navigation').getByRole('link', { name, exact: true })
}
