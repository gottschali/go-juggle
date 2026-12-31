import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, waitFor } from 'storybook/test'
import {
  endedSession,
  http,
  practiceLogs,
  signedIn,
  trick531,
  unsortedRuns,
} from '../../.storybook/msw-handlers'
import { UnsortedRuns } from './UnsortedRuns'

const sorted = fn()

const meta = {
  component: UnsortedRuns,
  tags: ['ai-generated'],
  args: { sessionId: endedSession.id },
  beforeEach({ msw }) {
    sorted.mockClear()
    msw.use(
      signedIn,
      http.get('/unsorted-runs', ({ response }) => response(200).json(unsortedRuns)),
      http.post('/practice-sessions/{id}/unsorted-runs/sort', async ({ request, response }) => {
        sorted(await request.json())
        return response(200).json(practiceLogs)
      }),
    )
  },
} satisfies Meta<typeof UnsortedRuns>

export default meta
type Story = StoryObj<typeof meta>

/** One group with a trick it may be, logged with a tap, and one to pick a trick for. */
export const Groups: Story = {
  play: async ({ canvas, userEvent }) => {
    await expect(await canvas.findByText('Penguin catches')).toBeVisible()
    await userEvent.click(canvas.getByRole('button', { name: 'Log as 531' }))
    await waitFor(() => expect(sorted).toHaveBeenCalledWith({ runs: [3, 4], trickId: trick531.id }))
  },
}
