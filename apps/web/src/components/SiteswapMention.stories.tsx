import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { SiteswapMention } from './SiteswapMention'

const meta = {
  component: SiteswapMention,
  tags: ['ai-generated'],
  args: { pattern: '531' },
} satisfies Meta<typeof SiteswapMention>

export default meta
type Story = StoryObj<typeof meta>

/** A pattern named in a sentence, `[531](siteswap:531)`: a link to its info page. */
export const Pattern: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: '531' })).toHaveAttribute(
      'href',
      '/apps/info?pattern=531',
    )
  },
}

/** With words of its own, `[the snake](siteswap:50505)`: the link says them. */
export const WithText: Story = { args: { pattern: '50505', text: 'the snake' } }
