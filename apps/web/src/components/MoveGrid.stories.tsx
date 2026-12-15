import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn } from 'storybook/test'
import { MoveGrid } from './MoveGrid'

const meta = {
  component: MoveGrid,
  tags: ['ai-generated'],
  args: { value: 'crossunder', onChange: fn() },
} satisfies Meta<typeof MoveGrid>

export default meta
type Story = StoryObj<typeof meta>

/**
 * In the event inspector, without the pictures (no animation to preview on):
 * the tiles by name, the picked one marked, and another picked by a click.
 */
export const Picking: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByRole('button', { name: 'Crossunder (move)' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await userEvent.click(canvas.getByRole('button', { name: 'Slam (move)' }))
    await expect(args.onChange).toHaveBeenCalledWith('slam')
  },
}
