import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { CompletionProgress } from './CompletionProgress'

const meta = {
  component: CompletionProgress,
  tags: ['ai-generated'],
} satisfies Meta<typeof CompletionProgress>

export default meta
type Story = StoryObj<typeof meta>

export const Partway: Story = {
  args: { total: 0.4, relative: 0.65 },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('40%')).toBeVisible()
    await expect(canvas.getByText('65%')).toBeVisible()
  },
}

export const NotStarted: Story = { args: { total: 0, relative: 0 } }

export const Complete: Story = { args: { total: 1, relative: 1 } }

export const SmallWithoutLabel: Story = {
  args: { total: 0.25, relative: 0.5, size: 'sm', withLabel: false },
}
