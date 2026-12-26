import { expect, test } from '@playwright/test'
import { navLink } from './nav'

// The service worker keeps the app loadable offline; the config blocks it elsewhere.
// Without a graphics card the 3D animator draws on the processor and holds the
// info page up for seconds, more so beside other tests, and none here looks at it.
test.use({ serviceWorkers: 'allow', launchOptions: { args: ['--disable-3d-apis'] } })

// The siteswap library runs locally as a WASM module, so everything except
// the server-rendered graph SVG keeps working without a network connection
// once the app (and the WASM artifact) has loaded.
test('info and generator keep working offline', async ({ page, context }) => {
  // Cold chunk loads and a full generator run: more than the default 30 s.
  test.setTimeout(90_000)
  // Nothing here needs another site, and waiting below for the network to
  // fall quiet would otherwise wait on someone else's server.
  await context.route(/^https?:\/\/(?!localhost|127\.0\.0\.1)/, (route) => route.abort())

  // Loading the info panel triggers the first WASM call, which fetches the
  // module while the network is still up.
  await page.goto('/apps/info')
  await expect(page.getByText('531', { exact: true }).first()).toBeVisible()
  // Pages are code-split, so the generator this test navigates to below has
  // to be fetched too: visit it now, while there is still a network. (In a
  // real install the service worker has precached every chunk; the dev
  // server this runs against has no service worker.)
  await (await navLink(page, 'Generator')).click()
  // The first visit compiles and fetches the page's chunk from the dev server.
  await expect(page.getByRole('button', { name: /generate/i })).toBeVisible({
    timeout: 20_000,
  })
  await (await navLink(page, 'Info')).click()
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
  await (await navLink(page, 'Generator')).click()
  await page.getByRole('button', { name: /generate/i }).click()
  await expect(page.getByText(/Found \d+ siteswaps/)).toBeVisible({
    timeout: 30_000,
  })
})

// The game's code is precached with every other chunk, and its state graph is
// computed by the same WASM module, so a run needs no network either.
test('the game keeps working offline', { tag: '@desktop' }, async ({ page, context }) => {
  await page.goto('/apps/game/pattern?pattern=531')
  // The first run's graph comes from the WASM module: wait until it has loaded.
  await expect(page.getByText('Press a key to start')).toBeVisible()
  await page.waitForLoadState('networkidle')

  await context.setOffline(true)

  await page.keyboard.press('5')
  const tryAgain = page.getByText(/to try again\./)
  await expect(tryAgain).toHaveCount(0)
  // A second key right after the first comes before its beat's window: the
  // run ends, whatever the reason, so the game is judging keys with no network.
  await page.keyboard.press('2')
  await expect(tryAgain).toBeVisible()
})
