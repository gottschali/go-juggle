import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, within } from 'storybook/test'
import { signedIn } from '../../.storybook/msw-handlers'
import { InstagramShare } from './InstagramShare'

const meta = {
  component: InstagramShare,
  tags: ['ai-generated'],
  args: { links: ['https://www.instagram.com/reel/Example1/'], onCancel: fn(), onSaved: fn() },
} satisfies Meta<typeof InstagramShare>
export default meta
type Story = StoryObj<typeof meta>

export const MultipleLinks: Story = {
  args: {
    links: ['https://www.instagram.com/reel/Example1/', 'https://www.instagram.com/p/Example2/'],
  },
  beforeEach: ({ msw }) => msw.use(signedIn),
  play: async ({ canvas, userEvent, canvasElement }) => {
    await expect(canvas.queryByText('Add link')).toBeNull()
    await userEvent.click(canvas.getAllByRole('radio')[1])
    await userEvent.click(await canvas.findByPlaceholderText('Which trick?'))
    await userEvent.click(
      await within(canvasElement.ownerDocument.body).findByRole('option', { name: 'Cascade' }),
    )
    await expect(await canvas.findByRole('button', { name: 'Add link' })).toBeVisible()
  },
}
export const InvalidLink: Story = { args: { links: [] } }
