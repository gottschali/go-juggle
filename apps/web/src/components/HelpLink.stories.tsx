import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { HelpLink } from './HelpLink'

const meta = {
  component: HelpLink,
  tags: ['ai-generated'],
  args: { topic: 'tags', label: 'What tags are for, and how they differ from lists' },
} satisfies Meta<typeof HelpLink>

export default meta
type Story = StoryObj<typeof meta>

/** Beside a heading: the tooltip says what the help article covers, the click opens it. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('link', { name: 'Help: What tags are for, and how they differ from lists' }),
    ).toHaveAttribute('href', '/help/tags')
  },
}

/** Smaller, beside small print. */
export const Small: Story = { args: { size: 12 } }
