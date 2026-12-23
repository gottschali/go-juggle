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

test('Instagram share waits for login and review, cancels and rejects repeats', async ({
  page,
  context,
}) => {
  test.skip(!process.env.DATABASE_URL, 'needs the database')
  test.setTimeout(90000)
  const stamp = Date.now()
  const email = 'share-' + stamp + '@example.com'
  const password = 'instagram-test-pass'
  expect(
    (
      await context.request.post('/api/v1/auth/register', {
        data: { email, password, username: 'share_' + stamp },
      })
    ).ok(),
  ).toBe(true)
  const id = uuidv7()
  expect(
    (await context.request.post('/api/v1/tricks', { data: { id, name: 'Share practice' } })).ok(),
  ).toBe(true)
  const endpoint = '/api/v1/tricks/' + id
  await context.clearCookies()
  await page.goto('/')
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await page.reload()
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  const target = (await (await context.request.get('/manifest.webmanifest')).json()).share_target
  expect(target.params).toMatchObject({ url: 'url', text: 'text', title: 'title' })
  const share = async (text: string, url = '') => {
    await page.evaluate(
      ({ target, text, url }) => {
        const form = document.createElement('form')
        form.method = target.method
        form.action = target.action
        form.enctype = target.enctype
        for (const [name, value] of Object.entries({ text, url })) {
          const field = document.createElement('input')
          field.type = 'hidden'
          field.name = name
          field.value = value
          form.append(field)
        }
        document.body.append(form)
        form.requestSubmit()
      },
      { target, text, url },
    )
    await expect(page.getByRole('heading', { name: 'Add video link' })).toBeVisible()
  }
  const reel = 'https://www.instagram.com/reel/Example1/'
  const pick = async () => {
    await page.getByPlaceholder('Which trick?').click()
    await page.getByRole('option', { name: 'Share practice' }).click()
    await expect(page.getByText(/Only you can see this link/)).toBeVisible()
  }
  const links = async () => (await context.request.get(endpoint + '/links')).json()
  await share('https://example.com/')
  await expect(page.getByText(/No YouTube video/)).toBeVisible()
  const cancel = page.getByRole('button', { name: 'Cancel', exact: true })
  await cancel.click()
  await expect(page).not.toHaveURL(/receive-video/)
  await share('Check out https://instagram.com/p/Second/', reel + '?igsh=private')
  await page.getByRole('radio', { name: reel }).check()
  await page.getByLabel(/^Email/).fill(email)
  await page.getByLabel(/^Password/).fill(password)
  await page.getByLabel(/^Password/).press('Enter')
  await pick()
  await cancel.click()
  await expect(page).not.toHaveURL(/receive-video/)
  expect(await links()).toEqual([])
  await share('Watch ' + reel + '?igsh=test')
  await pick()
  await page.getByRole('button', { name: 'Add link' }).click()
  await expect(page).toHaveURL(new RegExp(id))
  expect(await links()).toMatchObject([{ kind: 'media', url: reel }])
  await share('', reel)
  await pick()
  await expect(page.getByText(/already on this trick/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Add link' })).toHaveCount(0)
  expect(await links()).toHaveLength(1)
  await cancel.click()
  await share('https://youtube.com/shorts/abcdefghijk?si=secret&t=85')
  await pick()
  await expect(page.getByLabel('Start time (m:ss)')).toHaveValue('1:25')
  await page.getByRole('button', { name: 'Add link' }).click()
  await expect(page).toHaveURL(new RegExp(id))
  await share('https://youtu.be/abcdefghijk')
  await pick()
  await expect(page.getByText(/already on this trick/)).toBeVisible()
  expect(await links()).toHaveLength(2)
  await page.goto('/apps/tricks/' + id)
  const options = page.getByRole('button', { name: /^Video options for/ })
  await expect(options).toHaveCount(2)
  await options.last().click()
  await page.getByRole('menuitem', { name: 'Remove link' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Remove', exact: true }).click()
  await expect(options).toHaveCount(1)
  expect(await links()).toHaveLength(1)
  const trick = await (await context.request.get(endpoint)).json()
  expect(trick.owned).toBe(true)
  expect(trick.community).toBeFalsy()
})
