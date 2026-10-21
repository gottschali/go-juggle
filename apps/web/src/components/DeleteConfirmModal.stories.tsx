import { Text } from '@mantine/core'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, within } from 'storybook/test'
import { DeleteConfirmModal } from './DeleteConfirmModal'

const meta = {
  component: DeleteConfirmModal,
  tags: ['ai-generated'],
  args: {
    opened: true,
    onClose: fn(),
    what: 'this log',
    onConfirm: fn(async () => {}),
  },
} satisfies Meta<typeof DeleteConfirmModal>

export default meta
type Story = StoryObj<typeof meta>

export const Confirm: Story = {
  play: async ({ canvasElement, userEvent, args }) => {
    // The modal renders in a portal on document.body.
    const body = within(canvasElement.ownerDocument.body)
    const dialog = await body.findByRole('dialog', { name: 'Delete this log?' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete' }))
    await expect(args.onConfirm).toHaveBeenCalledOnce()
    await expect(args.onClose).toHaveBeenCalledOnce()
  },
}

export const WithDetails: Story = {
  args: {
    what: 'the list "Three-ball basics"',
    children: <Text size="sm">Its 12 tricks stay in your library.</Text>,
  },
}

export const Failing: Story = {
  args: { onConfirm: fn(async () => Promise.reject(new Error('Network unreachable'))) },
  play: async ({ canvasElement, userEvent, args }) => {
    const body = within(canvasElement.ownerDocument.body)
    const dialog = await body.findByRole('dialog', { name: 'Delete this log?' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete' }))
    await expect(await within(dialog).findByText('Network unreachable')).toBeVisible()
    await expect(args.onClose).not.toHaveBeenCalled()
  },
}
