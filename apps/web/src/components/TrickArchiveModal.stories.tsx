import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, within } from 'storybook/test'
import { cascade, http, signedIn } from '../../.storybook/msw-handlers'
import { TrickArchiveModal } from './TrickArchiveModal'

const meta = {
  component: TrickArchiveModal,
  tags: ['ai-generated'],
  parameters: { layout: 'fullscreen' },
  args: { onClose: fn() },
  beforeEach: ({ msw }) => {
    msw.use(signedIn)
  },
} satisfies Meta<typeof TrickArchiveModal>

export default meta
type Story = StoryObj<typeof meta>

/** An archived trick can be opened or restored from the library. */
export const ArchivedTrick: Story = {
  beforeEach: ({ msw }) => {
    msw.use(http.get('/tricks', ({ response }) => response(200).json([cascade])))
  },
}

/** Restoring the last trick empties the archive. */
export const RestoreTrick: Story = {
  beforeEach: ({ msw }) => {
    let archived = true
    msw.use(
      http.get('/tricks', ({ response }) => response(200).json(archived ? [cascade] : [])),
      http.put('/tricks/{id}/library', ({ response }) => {
        archived = false
        return response(200).json({ archived: false })
      }),
    )
  },
  play: async ({ canvasElement, userEvent }) => {
    const dialog = within(
      await within(canvasElement.ownerDocument.body).findByRole('dialog', {
        name: 'Archived tricks',
      }),
    )
    await userEvent.click(await dialog.findByRole('button', { name: 'Restore Cascade' }))
    await expect(await dialog.findByText('Your archive is empty.')).toBeVisible()
  },
}
