import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { PassTable } from './PassTable'

const meta = {
  component: PassTable,
  tags: ['ai-generated'],
} satisfies Meta<typeof PassTable>

export default meta
type Story = StoryObj<typeof meta>

/** Two jugglers: the 3-count, each passing on the first beat and selfing on the others. */
export const ThreeCount: Story = {
  args: {
    rows: [
      ['3B', '3', '3'],
      ['3A', '3', '3'],
    ],
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByLabelText('Pass to B')).toBeInTheDocument()
  },
}

/** Three jugglers, A feeding both others: a walking feed. */
export const WalkingFeed: Story = {
  args: {
    rows: [
      ['3B', '3', '3C', '3', '3B', '3'],
      ['3A', '3', '3', '3', '3A', '3'],
      ['3', '3', '3A', '3', '3', '3'],
    ],
  },
}
