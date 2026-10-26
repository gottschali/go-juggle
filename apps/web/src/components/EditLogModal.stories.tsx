import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, waitFor, within } from 'storybook/test'
import { practiceLogs } from '../../.storybook/msw-handlers'
import { EditLogModal } from './EditLogModal'

const meta = {
  component: EditLogModal,
  tags: ['ai-generated'],
  args: { opened: true, onClose: fn(), log: practiceLogs[0] },
} satisfies Meta<typeof EditLogModal>

export default meta
type Story = StoryObj<typeof meta>

/** Fixing a typo in a log of catches: the value and the time, nothing else. */
export const Catches: Story = {
  play: async ({ canvasElement, userEvent, args }) => {
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'))
    await userEvent.click(dialog.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(args.onClose).toHaveBeenCalled())
  },
}

/** A timed run: the value is a duration. */
export const Duration: Story = { args: { log: practiceLogs[1] } }

/** Moving a log to another time: the date and time picker opens over the dialog. */
export const ChangingTheTime: Story = {
  play: async ({ canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body)
    const dialog = within(await body.findByRole('dialog'))
    await userEvent.click(dialog.getByRole('button', { name: 'Practiced' }))
    await expect(await body.findByRole('button', { name: 'Previous month' })).toBeVisible()
  },
}
