import { chromium } from '/home/juggle/repos/go-juggle/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const base = 'http://127.0.0.1:8123'
const browser = await chromium.launch()
const page = await (await browser.newContext({ viewport: { width: 900, height: 800 } })).newPage()
await page.goto(`${base}/profile`, { waitUntil: 'load' })
await page.waitForTimeout(1500)
await page.getByLabel('Email').fill('dev@example.com')
await page.locator('input[type="password"]').first().fill('devpassword123')
await page.getByRole('button', { name: /log in/i }).last().click()
await page.waitForTimeout(2500)
await page.goto(`${base}/apps/tricks`, { waitUntil: 'load' })
await page.waitForTimeout(2500)
await page.getByRole('button', { name: 'Manage tags' }).click()
await page.waitForTimeout(1200)
await page.screenshot({ path: '/tmp/gjshots/13-manage-tags.png' })
const color = page.getByRole('button', { name: /^Color / }).first()
if (await color.count()) {
  await color.click()
  await page.waitForTimeout(800)
  await page.screenshot({ path: '/tmp/gjshots/14-tag-color-picker.png' })
} else {
  console.log('no color button found')
}
await browser.close()
