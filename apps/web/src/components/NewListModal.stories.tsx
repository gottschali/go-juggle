import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, waitFor, within } from 'storybook/test'
import { NewListModal } from './ListForm'

const meta = {
  component: NewListModal,
  tags: ['ai-generated'],
  args: { opened: true, onClose: fn(), onCreated: fn() },
} satisfies Meta<typeof NewListModal>

export default meta
type Story = StoryObj<typeof meta>

/** From the Lists page: create the list, then close. */
export const Create: Story = {
  play: async ({ canvasElement, userEvent, args }) => {
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'))
    await userEvent.type(dialog.getByRole('textbox', { name: /Name/ }), 'Club passing')
    await userEvent.click(dialog.getByRole('button', { name: 'Create list' }))
    await waitFor(() => expect(args.onClose).toHaveBeenCalled())
    await expect(args.onCreated).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Club passing' }),
    )
  },
}

/** From a "Save to list" menu: the list is created and the item put on it. */
export const CreateAndSave: Story = {
  args: { submitLabel: 'Create and save', initial: { name: '531 variations' } },
}
