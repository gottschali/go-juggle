import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, within } from 'storybook/test'
import { nothingYet, signedIn } from '../../.storybook/msw-handlers'
import { ManageTagsModal } from './ManageTagsModal'

const meta = {
  component: ManageTagsModal,
  tags: ['ai-generated'],
  args: { opened: true, onClose: fn() },
} satisfies Meta<typeof ManageTagsModal>

export default meta
type Story = StoryObj<typeof meta>

/**
 * The user's tags, each with color, rename and delete; a fixed system tag
 * has none. A new tag's name must not repeat an existing one.
 */
export const WithTags: Story = {
  beforeEach: ({ msw }) => {
    msw.use(signedIn)
  },
  play: async ({ canvasElement, userEvent }) => {
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'))
    await expect(await dialog.findByText('system tag')).toBeVisible()
    await expect(dialog.queryByRole('button', { name: 'Delete learned' })).not.toBeInTheDocument()

    await userEvent.type(dialog.getByRole('textbox', { name: 'New tag name' }), 'Warm-Up')
    await expect(dialog.getByText('There is already a tag with this name')).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Add tag' })).toBeDisabled()
  },
}

/** Before the user has made any tags. */
export const Empty: Story = {
  beforeEach: ({ msw }) => {
    msw.use(...nothingYet)
  },
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body)
    await expect(await body.findByText('No tags yet.')).toBeVisible()
  },
}
