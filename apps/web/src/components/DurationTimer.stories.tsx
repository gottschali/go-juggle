import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, within } from 'storybook/test'
import { DurationTimer } from './DurationTimer'

const meta = {
  component: DurationTimer,
  tags: ['ai-generated'],
  args: { onUse: fn() },
} satisfies Meta<typeof DurationTimer>

export default meta
type Story = StoryObj<typeof meta>

/** The stopwatch behind the timer button, for timing a duration trick instead of typing it. */
export const Opened: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Timer' }))
    const body = within(canvasElement.ownerDocument.body)
    await expect(await body.findByRole('button', { name: /start/i })).toBeVisible()
  },
}
