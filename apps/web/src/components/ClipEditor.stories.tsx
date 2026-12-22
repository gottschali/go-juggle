import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn } from 'storybook/test'
import { ClipEditor } from './ClipEditor'

const meta = {
  component: ClipEditor,
  tags: ['ai-generated'],
  args: { video: new Blob(['unsupported'], { type: 'video/mp4' }), onClose: fn(), onSaved: fn() },
} satisfies Meta<typeof ClipEditor>
export default meta
type Story = StoryObj<typeof meta>

/** A shared file that the current browser cannot decode cannot be saved. */
export const UnsupportedShare: Story = {
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/couldn’t play the video/)).toBeVisible()
    await expect(canvas.getByRole('button', { name: 'Save on this device' })).toBeDisabled()
  },
}
