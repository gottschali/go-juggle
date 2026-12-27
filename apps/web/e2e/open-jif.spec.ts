/// <reference lib="dom" />
import { readFileSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'

const example = readFileSync(
  new URL('../../../packages/jif-io/fixtures/jif/531.jif', import.meta.url),
  'utf8',
)

// Chromium can't install the app here, so the test plays the system's part:
// it goes to the manifest's action with a file in the launch queue.
test('a launched .jif file opens on Siteswap Info', async ({ page, request }) => {
  const manifest = await (await request.get('/manifest.webmanifest')).json()
  const [handler] = manifest.file_handlers
  expect(Object.values(handler.accept)).toEqual([['.jif']])
  expect(handler.launch_type).toBe('multiple-clients')
  await page.addInitScript((text) => {
    const files = [{ getFile: () => Promise.resolve(new File([text], '531.jif')) }]
    Object.defineProperty(window, 'launchQueue', {
      value: { setConsumer: (consumer: (params: object) => void) => consumer({ files }) },
    })
  }, example)
  await page.goto(handler.action)
  await expect(page).toHaveURL(/\/apps\/info\?pattern=531$/)
})

test('a chosen file that is not JIF says so, and can be chosen again once mended', async ({
  page,
}, testInfo) => {
  await page.goto('/open-jif')
  const input = page.locator('input[type=file]')
  const path = testInfo.outputPath('a.jif')
  await writeFile(path, 'nope')
  await input.setInputFiles(path)
  await expect(page.getByRole('alert')).toHaveText('This is not a valid JIF file.')
  await expect(input).toHaveValue('')
  await writeFile(path, example)
  await input.setInputFiles(path)
  await expect(page).toHaveURL(/\/apps\/info\?pattern=531$/)
})
