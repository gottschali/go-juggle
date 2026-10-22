import type { Meta, StoryObj } from '@storybook/react-vite'
import { http } from 'msw'
import { expect, waitFor, within } from 'storybook/test'
import { customGoal, statGoal } from '../../.storybook/msw-handlers'
import { GoalAchieveButton } from './GoalAchieveButton'

const meta = {
  component: GoalAchieveButton,
  tags: ['ai-generated'],
  args: { goal: customGoal },
} satisfies Meta<typeof GoalAchieveButton>

export default meta
type Story = StoryObj<typeof meta>

/** A goal the user ticks off by hand, on the day it was done (today by default). */
export const CustomGoal: Story = {
  play: async ({ canvas, canvasElement, userEvent, msw }) => {
    let achieved = false
    msw.use(
      http.post('/api/v1/goals/:id/achieve', () => {
        achieved = true
      }),
    )
    await userEvent.click(canvas.getByRole('button', { name: 'Mark achieved' }))
    const popover = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'))
    await userEvent.click(popover.getByRole('button', { name: 'Mark achieved' }))
    await waitFor(() => expect(achieved).toBe(true))
  },
}

/** A goal measured from logs that no log has met yet: asks before ticking it off. */
export const StatGoal: Story = {
  args: { goal: statGoal },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Mark achieved' }))
    const body = within(canvasElement.ownerDocument.body)
    await expect(await body.findByText(/No log has met this goal yet/)).toBeVisible()
  },
}
