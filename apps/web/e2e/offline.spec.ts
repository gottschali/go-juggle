import { expect, test } from '@playwright/test'

// The siteswap library runs locally as a WASM module, so everything except
// the server-rendered graph SVG keeps working without a network connection
// once the app (and the WASM artifact) has loaded.
test('info and generator keep working offline', async ({ page, context }) => {
  // The info page embeds a third-party animator (passist.org). Nothing here
  // tests it, and waiting below for the network to fall quiet would otherwise
  // wait on someone else's server.
  await context.route(/^https?:\/\/(?!localhost|127\.0\.0\.1)/, (route) => route.abort())

  // Loading the info panel triggers the first WASM call, which fetches the
  // module while the network is still up.
  await page.goto('/apps/info')
  await expect(page.getByText('531', { exact: true }).first()).toBeVisible()
  // The state graph is lazily imported; wait until it has actually rendered
  // (stats line visible) so no module fetch is in flight when the network cuts out.
  await expect(page.getByRole('heading', { name: 'State graph' })).toBeVisible()
  await expect(page.getByText(/\d+ states · \d+ transitions/)).toBeVisible({
    timeout: 15_000,
  })
  await page.waitForLoadState('networkidle')

  await context.setOffline(true)

  // Pattern info is computed locally.
  const input = page.getByLabel('Siteswap pattern')
  await input.fill('744')
  await expect(page.getByText('744', { exact: true }).first()).toBeVisible()

  // Client-side navigation, then a full generator run, all offline.
  await page.getByRole('navigation').getByRole('link', { name: 'Generator', exact: true }).click()
  await page.getByRole('button', { name: /generate/i }).click()
  await expect(page.getByText(/Found \d+ siteswaps/)).toBeVisible({
    timeout: 30_000,
  })
})
