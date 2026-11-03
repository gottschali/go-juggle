import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, within } from 'storybook/test'
import { guestUser, signedInUser } from '../../.storybook/msw-handlers'
import { GuestMarker } from './GuestMarker'

const meta = {
  component: GuestMarker,
  tags: ['ai-generated'],
  args: { user: guestUser },
} satisfies Meta<typeof GuestMarker>

export default meta
type Story = StoryObj<typeof meta>

/** In the header of a guest: the practice is only in this browser, and the panel offers to keep it. */
export const Guest: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: /^Guest: only in this browser/ }))
    const body = within(canvasElement.ownerDocument.body)
    await expect(await body.findByText(/only in this browser and not backed up/)).toBeVisible()
    await userEvent.click(body.getByRole('button', { name: /add an email/ }))
    await expect(await body.findByRole('dialog', { name: 'Keep your practice' })).toBeVisible()
  },
}

/** A signed-in account has no marker: nothing is rendered. */
export const Account: Story = {
  args: { user: signedInUser },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('button')).toBeNull()
  },
}
