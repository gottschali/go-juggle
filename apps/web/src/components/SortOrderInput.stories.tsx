import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn } from 'storybook/test'
import { SortOrderInput } from './SortOrderInput'

const meta = {
  component: SortOrderInput,
  tags: ['ai-generated'],
  args: { onChange: fn() },
} satisfies Meta<typeof SortOrderInput>

export default meta
type Story = StoryObj<typeof meta>

/** The generator's sort order: each criterion breaks the ties of the one above. */
export const TwoCriteria: Story = {
  args: {
    value: [
      { key: 'props', direction: 'asc' },
      { key: 'period', direction: 'desc' },
    ],
  },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getAllByRole('button', { name: 'Move up' })[1])
    await expect(args.onChange).toHaveBeenCalledWith([
      { key: 'period', direction: 'desc' },
      { key: 'props', direction: 'asc' },
    ])
  },
}

/** Nothing picked: only the fixed notation tiebreaker applies. */
export const Empty: Story = { args: { value: [] } }
