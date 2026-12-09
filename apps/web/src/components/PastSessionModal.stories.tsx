import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, within } from 'storybook/test'
import { PastSessionModal } from './PastSessionModal'

const meta = {
  component: PastSessionModal,
  tags: ['ai-generated'],
  args: { onClose: fn() },
} satisfies Meta<typeof PastSessionModal>

export default meta
type Story = StoryObj<typeof meta>

/** Record a visit to a juggling convention from memory, with no trick results. */
export const FromMemory: Story = {
  play: async ({ args, canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body)
    const form = within(await body.findByRole('dialog', { name: 'Add a past session' }))
    await expect(form.getByRole('button', { name: 'Save session' })).toBeDisabled()
    await userEvent.click(form.getByRole('button', { name: 'Cancel' }))
    await expect(args.onClose).toHaveBeenCalled()
  },
}
