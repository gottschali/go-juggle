import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn } from 'storybook/test'
import { MetricToggle } from './MetricToggle'

const meta = {
  component: MetricToggle,
  tags: ['ai-generated'],
  args: { onChange: fn() },
} satisfies Meta<typeof MetricToggle>

export default meta
type Story = StoryObj<typeof meta>

export const Catches: Story = {
  args: { value: 'catches' },
  play: async ({ canvas, userEvent, args }) => {
    await expect(canvas.getByRole('radio', { name: 'Catches' })).toBeChecked()
    await userEvent.click(canvas.getByText('Duration'))
    await expect(args.onChange).toHaveBeenCalledWith('duration')
  },
}

export const Duration: Story = { args: { value: 'duration' } }

export const Small: Story = { args: { value: 'catches', size: 'sm' } }
