import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { endedSession } from '../../.storybook/msw-handlers'
import { SessionTimesEditor } from './SessionTimesEditor'

const meta = {
  component: SessionTimesEditor,
  tags: ['ai-generated'],
  args: { session: endedSession },
} satisfies Meta<typeof SessionTimesEditor>

export default meta
type Story = StoryObj<typeof meta>

/** An ended session's times, editable for one that was ended late. */
export const Ended: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Edit start and end' }))
    await expect(await canvas.findByRole('button', { name: 'Save' })).toBeEnabled()
  },
}
