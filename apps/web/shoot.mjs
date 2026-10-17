import { chromium } from '/home/juggle/repos/go-juggle/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'

const base = 'http://127.0.0.1:8123'
const out = '/tmp/gjshots'
const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } })
const page = await ctx.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`) })

const shot = async (name) => { await page.screenshot({ path: `${out}/${name}.png`, fullPage: true }) }

// Signed out: the header should offer a way in.
await page.goto(`${base}/`, { waitUntil: 'networkidle' })
await shot('01-dashboard-signed-out')

await page.goto(`${base}/help`, { waitUntil: 'networkidle' })
await shot('02-help-index')
await page.goto(`${base}/help/plans`, { waitUntil: 'networkidle' })
await shot('03-help-plans')
await page.goto(`${base}/help/nonsense`, { waitUntil: 'networkidle' })
console.log('unknown topic falls back to:', await page.locator('h1').first().innerText())

// Log in.
await page.goto(`${base}/profile`, { waitUntil: 'load' })
await page.waitForTimeout(1500)
await page.getByLabel('Email').fill('dev@example.com')
await page.locator('input[type="password"]').first().fill('devpassword123')
await page.getByRole('button', { name: /log in/i }).last().click()
await page.waitForTimeout(2500)
await shot('04-profile')

await page.goto(`${base}/profile?tab=goals`, { waitUntil: 'networkidle' })
await shot('05-profile-goals')
await page.goto(`${base}/profile?tab=logs`, { waitUntil: 'networkidle' })
await shot('06-profile-logs')
await page.goto(`${base}/profile?tab=practice`, { waitUntil: 'networkidle' })
await shot('07-profile-practice')

await page.goto(`${base}/apps/tricks`, { waitUntil: 'networkidle' })
await shot('08-tricks')
// The first trick with a siteswap.
const firstTrick = page.locator('a[href^="/apps/tricks/"]').first()
if (await firstTrick.count()) {
  await firstTrick.click()
  await page.waitForTimeout(2000)
  await shot('09-trick-detail')
}

await page.goto(`${base}/apps/lists`, { waitUntil: 'networkidle' })
await shot('10-lists')
await page.goto(`${base}/apps/practice-log`, { waitUntil: 'networkidle' })
await shot('11-practice-log')

console.log(errors.length ? `PAGE ERRORS:\n${errors.join('\n')}` : 'no page errors')
await browser.close()
