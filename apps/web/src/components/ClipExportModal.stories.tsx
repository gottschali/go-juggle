import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, within } from 'storybook/test'
import { ClipExportModal } from './ClipExportModal'

const meta = {
  component: ClipExportModal,
  tags: ['ai-generated'],
  args: { clip: new File(['sample'], 'practice.mp4', { type: 'video/mp4' }), onClose: fn() },
} satisfies Meta<typeof ClipExportModal>
export default meta
type Story = StoryObj<typeof meta>

/** A finished export can be downloaded even on a phone with native sharing. */
export const SaveClip: Story = {
  play: async ({ canvasElement }) => {
    const dialog = within(
      await within(canvasElement.ownerDocument.body).findByRole('dialog', { name: 'Clip' }),
    )
    await expect(dialog.getByRole('button', { name: 'Download MP4' })).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Add to trick' })).toBeVisible()
  },
}
