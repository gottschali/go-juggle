import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn } from 'storybook/test'
import { endedSession } from '../../.storybook/msw-handlers'
import { SessionTimesEditor } from './SessionTimesEditor'

const meta = {
  component: SessionTimesEditor,
  tags: ['ai-generated'],
  args: { session: endedSession, editing: false, onDone: fn() },
} satisfies Meta<typeof SessionTimesEditor>

export default meta
type Story = StoryObj<typeof meta>

/** An ended session: when it ended and how long was practiced, under the heading that names its start. */
export const Ended: Story = {}

/** After the session's Edit action: the start and end as a form, for a session ended late. */
export const Editing: Story = {
  args: { editing: true, session: { ...endedSession, linkUrl: 'https://example.com/convention' } },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('button', { name: 'Save' })).toBeEnabled()
    await expect(canvas.getByRole('textbox', { name: 'Photo or video link' })).toHaveValue(
      'https://example.com/convention',
    )
  },
}

/** A running session says nothing here: its heading has the start and the header its controls. */
export const Running: Story = {
  args: { session: { ...endedSession, endedAt: null } },
}
