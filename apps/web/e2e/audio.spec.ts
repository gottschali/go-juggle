import { expect, test } from '@playwright/test'
import { fileURLToPath } from 'node:url'

// Chromium plays this recording as the microphone, over and over: five balls
// for two seconds, then quiet. So the whole live path runs for real: the
// microphone prompt, the audio worklet (loaded under the server's content
// security policy), the resampler, the model and the run timer.
const recording = fileURLToPath(
  new URL('../../../packages/audio-tracker-core/data/5b10c.wav', import.meta.url),
)

test.use({
  launchOptions: {
    args: [
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      `--use-file-for-fake-audio-capture=${recording}`,
    ],
  },
})

test('the audio counter times a run heard on the microphone', async ({ page }) => {
  await page.goto('/apps/audio')
  await page.getByRole('button', { name: 'Start recording' }).click()
  await expect(page.getByRole('status')).toHaveText(/Listening for juggling|Juggling/)

  // The run ends in the quiet after the catches and is listed with its time.
  const runs = page.getByRole('table')
  await expect(runs).toBeVisible({ timeout: 30_000 })
  await expect(runs.getByRole('row').nth(1).getByRole('cell').nth(2)).toHaveText(/^\ds$/)

  await page.getByRole('button', { name: 'Stop recording' }).click()
  await expect(page.getByRole('status')).toHaveText(/Start recording/)
})
