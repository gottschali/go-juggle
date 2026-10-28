import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, waitFor } from 'storybook/test'
import { activity, milestoneGoal } from '../../.storybook/msw-handlers'
import { ActivityHeatmap } from './ActivityHeatmap'

const year = activity()

const meta = {
  component: ActivityHeatmap,
  tags: ['ai-generated'],
  args: { days: year.days, achievements: year.achievements, end: new Date() },
} satisfies Meta<typeof ActivityHeatmap>

export default meta
type Story = StoryObj<typeof meta>

/** A year of practice on the profile; a gold dot marks a day a goal was achieved. */
export const AYear: Story = {
  play: async ({ canvasElement, canvas }) => {
    const achieved = canvasElement.querySelector('[data-achieved]')
    await expect(achieved).not.toBeNull()
    // Clicking a day opens it below the calendar, with its logs.
    const day = canvasElement.querySelector<SVGRectElement>(
      `rect[data-date="${achieved!.getAttribute('data-achieved')}"]`,
    )!
    day.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await waitFor(() => expect(canvas.getByTestId('activity-day')).toBeVisible())
  },
}

/** A milestone reached three days ago: a larger orange dot than a plain goal's. */
export const WithMilestone: Story = {
  args: {
    achievements: [
      ...year.achievements,
      {
        date: new Date(Date.now() - 3 * 86_400_000).toLocaleDateString('sv'),
        goal: milestoneGoal,
      },
    ],
  },
  play: async ({ canvasElement, canvas }) => {
    await expect(canvasElement.querySelector('[data-milestone]')).not.toBeNull()
    await expect(canvas.getByText('Milestone')).toBeVisible()
  },
}

/** The last eight weeks only, where there is less room. */
export const EightWeeks: Story = { args: { weeks: 8 } }

/** A new account with nothing practiced. */
export const Empty: Story = { args: { days: [], achievements: [] } }
