import type { Meta, StoryObj } from '@storybook/react-vite'
import { fn } from 'storybook/test'
import { ShareButton } from './ShareButton'

const meta = {
  component: ShareButton,
  tags: ['ai-generated'],
  args: {
    content: fn(() => ({
      title: '531 on Go Juggle',
      text: 'A 3-ball pattern: 531',
      url: 'https://example.com/apps/info?pattern=531',
    })),
  },
} satisfies Meta<typeof ShareButton>

export default meta
type Story = StoryObj<typeof meta>

/**
 * Sharing a pattern: the phone's share sheet where there is one, else the
 * text and link copied. The content is read at click time, so it's what's
 * on screen then.
 */
export const Default: Story = {}

/** Where sharing is the point, as at the end of a blog post: a button that says so. */
export const WithLabel: Story = { args: { label: 'Share', size: 16 } }

/** Smaller, beside a heading. */
export const Small: Story = { args: { size: 18 } }
