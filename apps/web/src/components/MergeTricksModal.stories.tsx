import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, waitFor, within } from 'storybook/test'
import { duplicateGroup } from '../../.storybook/msw-handlers'
import { MergeTricksModal } from './MergeTricksModal'

const meta = {
  component: MergeTricksModal,
  tags: ['ai-generated'],
  args: {
    tricks: duplicateGroup.tricks,
    pattern: duplicateGroup.pattern,
    opened: true,
    onClose: fn(),
    onMerged: fn(),
  },
} satisfies Meta<typeof MergeTricksModal>

export default meta
type Story = StoryObj<typeof meta>

/**
 * Merging rotations of one pattern: the named trick is kept by default,
 * and every field the tricks disagree on gets a pick.
 */
export const Rotations: Story = {
  play: async ({ canvasElement, userEvent, args }) => {
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'))
    await userEvent.click(dialog.getByRole('button', { name: 'Merge into Box variation' }))
    await waitFor(() => expect(args.onMerged).toHaveBeenCalled())
  },
}

/** Two tricks picked by hand in the library, without a shared pattern. */
export const PickedByHand: Story = {
  args: { tricks: duplicateGroup.tricks.slice(0, 2), pattern: undefined },
}
