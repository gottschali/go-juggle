import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, waitFor, within } from 'storybook/test'
import { libraryRows } from '../../.storybook/msw-handlers'
import { TrickSearchModal } from './TrickSearchModal'

const meta = {
  component: TrickSearchModal,
  tags: ['ai-generated'],
  args: { opened: true, onClose: fn(), onPick: fn(), rows: libraryRows },
} satisfies Meta<typeof TrickSearchModal>

export default meta
type Story = StoryObj<typeof meta>

/** The trick picker's advanced search: every trick, filterable; a click picks it and closes. */
export const Picking: Story = {
  play: async ({ canvasElement, userEvent, args }) => {
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'))
    await userEvent.click(await dialog.findByText('Shower'))
    await waitFor(() => expect(args.onPick).toHaveBeenCalled())
    await expect(args.onClose).toHaveBeenCalled()
  },
}
