import type { Meta, StoryObj } from '@storybook/react-vite'
import { JugglerRows } from './JugglerRows'

const meta = {
  component: JugglerRows,
  tags: ['ai-generated'],
} satisfies Meta<typeof JugglerRows>

export default meta
type Story = StoryObj<typeof meta>

/** Two jugglers: the 3-count, <3p33|3p33>. */
export const ThreeCount: Story = {
  args: {
    rows: [
      ['3B', '3', '3'],
      ['3A', '3', '3'],
    ],
  },
}

/** Three jugglers, A passing to both others: a walking feed. */
export const WalkingFeed: Story = {
  args: {
    rows: [
      ['3B', '3', '3', '3', '3B', '3C'],
      ['3A', '3', '3', '3A', '3', '3'],
      ['3', '3', '3', '3', '3', '3A'],
    ],
  },
}
