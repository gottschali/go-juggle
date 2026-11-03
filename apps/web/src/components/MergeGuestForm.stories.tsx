import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn } from 'storybook/test'
import { MergeGuestForm } from './MergeGuestForm'

const meta = {
  component: MergeGuestForm,
  tags: ['ai-generated'],
  args: { onDone: fn() },
} satisfies Meta<typeof MergeGuestForm>

export default meta
type Story = StoryObj<typeof meta>

/** A guest who already has an account: log in, and choose whether the guest practice joins it or is dropped. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('radio', { name: 'Add it to this account' })).toBeChecked()
    await expect(canvas.getByRole('radio', { name: 'Discard it' })).not.toBeChecked()
  },
}
