import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn } from 'storybook/test'
import { HandRequirementPicker } from './HandSide'

const meta = {
  component: HandRequirementPicker,
  tags: ['ai-generated'],
  args: { onChange: fn() },
} satisfies Meta<typeof HandRequirementPicker>

export default meta
type Story = StoryObj<typeof meta>

/** With neither hand selected, tagged and untagged logs all count. */
export const AllLogs: Story = { args: { value: '' } }

/** Selecting the other hand upgrades a one-hand target to separate targets for both. */
export const OneHand: Story = {
  args: { value: 'left' },
  play: async ({ canvas, args, userEvent }) => {
    await userEvent.click(canvas.getByText('Right', { exact: true }))
    await expect(args.onChange).toHaveBeenCalledWith('both')
  },
}

/** Each hand independently has to meet the same target. */
export const BothHands: Story = {
  args: { value: 'both' },
  play: async ({ canvas, args, userEvent }) => {
    await userEvent.click(canvas.getByText('Left', { exact: true }))
    await expect(args.onChange).toHaveBeenCalledWith('right')
  },
}
