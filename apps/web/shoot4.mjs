import { chromium } from '/home/juggle/repos/go-juggle/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const base = 'http://127.0.0.1:8123'
const browser = await chromium.launch()
// A phone, which is where the plan row had to shrink.
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })
const page = await ctx.newPage()
await page.goto(`${base}/profile`, { waitUntil: 'load' })
await page.waitForTimeout(1500)
await page.getByLabel('Email').fill('dev@example.com')
await page.locator('input[type="password"]').first().fill('devpassword123')
await page.getByRole('button', { name: /log in/i }).last().click()
await page.waitForTimeout(2500)
await page.goto(`${base}/apps/practice-log/plans/01a1411d-9711-7684-b502-0c2fe82c5228`, { waitUntil: 'load' })
await page.waitForTimeout(2500)
await page.screenshot({ path: '/tmp/gjshots/15-plan-before-sort.png', fullPage: true })
const sort = page.getByRole('button', { name: /warm up first/i })
console.log('sort button:', await sort.count())
if (await sort.count()) {
  await sort.click()
  await page.waitForTimeout(1500)
  await page.screenshot({ path: '/tmp/gjshots/16-plan-after-sort.png', fullPage: true })
}
await browser.close()
