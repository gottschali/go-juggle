import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, waitFor } from 'storybook/test'
import { activity } from '../../.storybook/msw-handlers'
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

/** The last eight weeks only, where there is less room. */
export const EightWeeks: Story = { args: { weeks: 8 } }

/** A new account with nothing practiced. */
export const Empty: Story = { args: { days: [], achievements: [] } }
