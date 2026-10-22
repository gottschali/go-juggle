import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, waitFor, within } from 'storybook/test'
import { forgottenSession } from '../../.storybook/msw-handlers'
import { EndSessionDialog } from './EndSessionDialog'

const meta = {
  component: EndSessionDialog,
  tags: ['ai-generated'],
  args: {
    session: forgottenSession,
    suggestedEnd: new Date(Date.now() - 4 * 3_600_000),
    opened: true,
    onClose: fn(),
    onEnded: fn(),
  },
} satisfies Meta<typeof EndSessionDialog>

export default meta
type Story = StoryObj<typeof meta>

/** A session left running: the end time starts from the app's guess. */
export const Forgotten: Story = {
  play: async ({ canvasElement, userEvent, args }) => {
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'))
    await expect(dialog.getByText(/at the park/)).toBeVisible()
    await userEvent.click(dialog.getByRole('button', { name: 'End session' }))
    await waitFor(() => expect(args.onEnded).toHaveBeenCalled())
  },
}

/** Before starting a new session, the old one is ended first. */
export const BeforeANewSession: Story = { args: { confirmLabel: 'End and start a new one' } }
