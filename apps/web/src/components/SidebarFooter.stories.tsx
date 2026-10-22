import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn } from 'storybook/test'
import { SidebarFooter } from './SidebarFooter'

const meta = {
  component: SidebarFooter,
  tags: ['ai-generated'],
  args: { onNavigate: fn() },
} satisfies Meta<typeof SidebarFooter>

export default meta
type Story = StoryObj<typeof meta>

/** The bottom of the navigation: the static pages, and who made this. A link closes the phone's drawer. */
export const Default: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole('link', { name: 'About' }))
    await expect(args.onNavigate).toHaveBeenCalled()
  },
}
