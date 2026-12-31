import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, waitFor } from 'storybook/test'
import { http, practiceLogs, signedIn, trick531 } from '../../.storybook/msw-handlers'
import { NewBests } from './NewBests'

const confirmed = fn()
const best = { ...practiceLogs[0], bestUnconfirmed: true }

const meta = {
  component: NewBests,
  tags: ['ai-generated'],
  args: {
    // The lower one of the two is not asked about: confirming the other covers it.
    logs: [best, { ...best, id: '01960000-0000-7000-8000-000000000609', maxValue: 38 }],
    tricks: new Map([[trick531.id, trick531]]),
  },
  beforeEach({ msw }) {
    confirmed.mockClear()
    msw.use(
      signedIn,
      http.post('/practice-logs/{id}/confirm-best', ({ params, response }) => {
        confirmed(params.id)
        return response(200).json([practiceLogs[0]])
      }),
    )
  },
} satisfies Meta<typeof NewBests>

export default meta
type Story = StoryObj<typeof meta>

/** A best the watch counted: confirmed, corrected or deleted. */
export const OneQuestionPerTrick: Story = {
  play: async ({ canvas, userEvent }) => {
    const buttons = await canvas.findAllByRole('button', { name: 'Confirm best' })
    await expect(buttons).toHaveLength(1)
    await userEvent.click(buttons[0])
    await waitFor(() => expect(confirmed).toHaveBeenCalledWith(best.id))
  },
}
