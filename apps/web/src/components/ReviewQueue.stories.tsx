import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn } from 'storybook/test'
import { nothingYet, signedIn } from '../../.storybook/msw-handlers'
import { ReviewQueue } from './ReviewQueue'

const meta = {
  component: ReviewQueue,
  tags: ['ai-generated'],
  args: { onLog: fn() },
} satisfies Meta<typeof ReviewQueue>

export default meta
type Story = StoryObj<typeof meta>

/**
 * The tricks whose review has come due, each with a button that logs it in
 * the page's log form: one graded (its interval, and a lapse), one only
 * snoozed so far ("new").
 */
export const Due: Story = {
  beforeEach: ({ msw }) => {
    msw.use(signedIn)
  },
  play: async ({ canvas, args, userEvent }) => {
    await expect(await canvas.findByText('Due for review')).toBeVisible()
    await expect(canvas.getByText('6d')).toBeVisible()
    await expect(canvas.getByText('shared.new')).toBeVisible()
    await userEvent.click(canvas.getAllByRole('button', { name: /^Log / })[0])
    await expect(args.onLog).toHaveBeenCalledTimes(1)
  },
}

/** More due than fit: the rest behind "Show all". */
export const Limited: Story = {
  beforeEach: ({ msw }) => {
    msw.use(signedIn)
  },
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
