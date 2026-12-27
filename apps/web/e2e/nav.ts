import { expect, type Page } from '@playwright/test'

/**
 * Waits for the app to have drawn over a prerendered page: only the app has the
 * footer. A click or a fill finds its element again when the app replaces it,
 * but a scroll or a measurement does not.
 */
export const appStarted = (page: Page) => expect(page.locator('footer')).toBeAttached()

/**
 * A link in the app's navbar. On a phone the navbar is a drawer behind the
 * burger, so it is opened first. On a desktop it starts open and the burger
 * only closes it, so it is left alone. (A closed drawer is off-screen, not
 * hidden, so the link's own visibility cannot tell the two apart.)
 */
const PHONE_WIDTH = 768 // the `sm` breakpoint, src/breakpoints.ts

export async function navLink(page: Page, name: string) {
  const phone = (page.viewportSize()?.width ?? Infinity) < PHONE_WIDTH
  if (phone) await page.getByRole('button', { name: 'Toggle navigation' }).click()
  return page.getByRole('navigation').getByRole('link', { name, exact: true })
}
