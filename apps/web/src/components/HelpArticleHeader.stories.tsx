import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { HelpArticleHeader } from './HelpArticleHeader'

const meta = {
  component: HelpArticleHeader,
  tags: ['ai-generated'],
  args: { topic: 'goals' },
} satisfies Meta<typeof HelpArticleHeader>

export default meta
type Story = StoryObj<typeof meta>

/** The top of a help article: the concept's icon beside the article's title. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 1, name: 'Goals' })).toBeVisible()
  },
}

/** The help index, under the help icon. */
export const Index: Story = { args: { topic: 'index' } }
