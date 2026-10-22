import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, within } from 'storybook/test'
import { PastLogModal } from './PastLogModal'

const meta = {
  component: PastLogModal,
  tags: ['ai-generated'],
  args: { opened: true, onClose: fn() },
} satisfies Meta<typeof PastLogModal>

export default meta
type Story = StoryObj<typeof meta>

/** Entering practice from a paper notebook: dated by hand, outside any session. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'))
    await expect(dialog.getByText('Logged on its own, outside any session.')).toBeVisible()
  },
}
