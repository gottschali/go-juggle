import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, within } from 'storybook/test'
import { signedInUser, trick441 } from '../../.storybook/msw-handlers'
import { LocalClips } from './LocalClips'

const meta = {
  component: LocalClips,
  tags: ['ai-generated'],
  args: { userId: signedInUser.id, trickId: trick441.id },
} satisfies Meta<typeof LocalClips>
export default meta
type Story = StoryObj<typeof meta>

/** Personal videos work on community tricks even when the viewer cannot edit links. */
export const CommunityTrick: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Add video' }))
    const body = within(canvasElement.ownerDocument.body)
    await expect(await body.findByRole('menuitem', { name: 'Choose from gallery' })).toBeVisible()
    await expect(body.getByRole('menuitem', { name: 'Record video' })).toBeVisible()
    await expect(body.queryByRole('menuitem', { name: 'Paste video link' })).toBeNull()
  },
}
