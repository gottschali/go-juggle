import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, within } from 'storybook/test'
import { lists, signedIn } from '../../.storybook/msw-handlers'
import { ListShareButton } from './ListShareButton'

const meta = {
  component: ListShareButton,
  tags: ['ai-generated'],
  parameters: { layout: 'fullscreen' },
  beforeEach: ({ msw }) => {
    msw.use(signedIn)
  },
} satisfies Meta<typeof ListShareButton>

export default meta
type Story = StoryObj<typeof meta>

/** Show what people can see when a list is published. */
export const Public: Story = {
  args: { list: { ...lists[0], visibility: 'public' } },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Share' }))
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'))
    await expect(dialog.getByRole('radio', { name: 'Public' })).toBeChecked()
    await expect(dialog.getByText(/Your goals are hidden/)).toBeVisible()
  },
}
