import type { Meta, StoryObj } from '@storybook/react-vite'
import { InstagramEmbed } from './InstagramEmbed'

const meta = {
  component: InstagramEmbed,
  tags: ['ai-generated'],
  args: { postId: 'Dbk8tuHool_', title: 'Juggling on Instagram' },
} satisfies Meta<typeof InstagramEmbed>

export default meta
type Story = StoryObj<typeof meta>

/**
 * The About page's video before the visitor asks for it: nothing comes from
 * Instagram until the button is pressed, and the link opens the post there.
 */
export const BeforeLoading: Story = {}
