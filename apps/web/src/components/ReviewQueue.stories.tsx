import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { nothingYet } from '../../.storybook/msw-handlers'
import { ReviewQueue } from './ReviewQueue'

const meta = {
  component: ReviewQueue,
  tags: ['ai-generated'],
} satisfies Meta<typeof ReviewQueue>

export default meta
type Story = StoryObj<typeof meta>

/**
 * The tricks whose review has come due, each with a quick log form: one
 * graded (its interval, and a lapse), one only snoozed so far ("new").
 */
export const Due: Story = {
  play: async ({ canvas }) => {
    await expect(await canvas.findByText('Due for review')).toBeVisible()
    await expect(canvas.getByText('6d')).toBeVisible()
    await expect(canvas.getByText('new')).toBeVisible()
  },
}

/** More due than fit: the rest behind "Show all". */
export const Limited: Story = {
  args: { limit: 1 },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Show all 2' }))
    await expect(canvas.getByRole('button', { name: 'Show fewer' })).toBeVisible()
  },
}

/** Nothing due: the queue isn't shown at all. */
export const NothingDue: Story = {
  beforeEach: ({ msw }) => {
    msw.use(...nothingYet)
  },
}
