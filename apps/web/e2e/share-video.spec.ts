/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test'
import { unlink, writeFile } from 'node:fs/promises'
import { uuidv7 } from '../src/lib/uuid'

test.use({ serviceWorkers: 'allow' })

// A short, silent recording, generated locally without camera permission.
async function sampleVideo(page: Page) {
  return page.evaluate(async () => {
    const canvas = document.createElement('canvas')
    const stream = canvas.captureStream(10)
    const recorder = new MediaRecorder(stream, { mimeType: 'video/webm' })
    const recording = new Promise<Blob>((resolve) => {
      recorder.ondataavailable = (e) => resolve(e.data)
    })
    recorder.start()
    canvas.getContext('2d')!.fillRect(0, 0, 10, 10)
    await new Promise((resolve) => setTimeout(resolve, 300))
    recorder.stop()
    const clip = await recording
    stream.getTracks().forEach((track) => track.stop())
    return Array.from(new Uint8Array(await clip.arrayBuffer()))
  })
}

// The installed Android app receives a multipart navigation. Offline delivery
// exercises the built worker, without a server endpoint or a committed clip.
test('a shared practice video reaches the picker offline exactly once', async ({
  page,
  context,
}) => {
  test.setTimeout(60000)
  await page.goto('/')
  const manifest = await (await context.request.get('/manifest.webmanifest')).json()
  const target = manifest.share_target
  expect(target.params.files[0].accept).toContain('video/*')
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await page.reload()
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  await context.setOffline(true)
  await page.evaluate(
    ({ action, method, enctype, name, bytes }) => {
      const data = new DataTransfer()
      data.items.add(new File([new Uint8Array(bytes)], 'practice.webm', { type: 'video/webm' }))
      const form = document.createElement('form')
      Object.assign(form, { action, method, enctype })
      const input = document.createElement('input')
      input.type = 'file'
      input.name = name
      input.files = data.files
      form.append(input)
      document.body.append(form)
      form.requestSubmit()
    },
    {
      bytes: await sampleVideo(page),
      action: target.action,
      method: target.method,
      enctype: target.enctype,
      name: target.params.files[0].name,
    },
  )
  await expect(page.getByRole('textbox', { name: 'Trick', exact: true })).toBeVisible()
  await expect(page.locator('video')).toHaveJSProperty('videoWidth', 300)
  await page.reload()
  await expect(page.getByText(/^No video is available/)).toBeVisible()
  await expect(page.locator('video')).toHaveCount(0)
})

// A file-backed Blob.slice() can pass a reload while the original still exists.
// Move past that false positive by removing the test's own source file.
test('saved practice video survives removal of the original and stays out of links', async ({
  page,
  context,
}, testInfo) => {
  test.skip(!process.env.DATABASE_URL, 'needs the database')
  test.setTimeout(60000)
  expect((await context.request.post('/api/v1/auth/guest')).ok()).toBe(true)
  const id = uuidv7()
  expect(
    (await context.request.post('/api/v1/tricks', { data: { id, name: 'Video test' } })).ok(),
  ).toBe(true)
  await page.goto('/apps/tricks/' + id)
  await page.getByRole('button', { name: 'Not now' }).click()
  const path = testInfo.outputPath('camera.webm')
  await writeFile(path, new Uint8Array(await sampleVideo(page)))
  await page.getByRole('button', { name: 'Add video' }).click()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('menuitem', { name: 'Choose from gallery' }).click()
  await (await chooser).setFiles(path)
  const dialog = page.getByRole('dialog', { name: 'Practice video' })
  await dialog.getByLabel('Label (optional)').fill('First session')
  await dialog.getByRole('button', { name: 'Save on this device' }).click()
  const open = page.getByRole('button', { name: 'First session', exact: true })
  await expect(open).toBeVisible()
  await unlink(path)
  await page.reload()
  await open.click()
  await expect(
    page.getByRole('dialog', { name: 'First session' }).locator('video'),
  ).toHaveJSProperty('videoWidth', 300)
  expect(await (await context.request.get('/api/v1/tricks/' + id + '/links')).json()).toEqual([])
})
