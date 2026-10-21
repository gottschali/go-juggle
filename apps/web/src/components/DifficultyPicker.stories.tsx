import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn } from 'storybook/test'
import { DifficultyPicker } from './DifficultyPicker'

const meta = {
  component: DifficultyPicker,
  tags: ['ai-generated'],
  args: { onChange: fn() },
} satisfies Meta<typeof DifficultyPicker>

export default meta
type Story = StoryObj<typeof meta>

export const NotRated: Story = {
  args: { value: '' },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole('radio', { name: 'Difficulty 3 of 10' }))
    await expect(args.onChange).toHaveBeenCalledWith(3)
  },
}

export const Rated: Story = {
  args: { value: 7 },
  play: async ({ canvas, userEvent, args }) => {
    const seven = canvas.getByRole('radio', { name: 'Difficulty 7 of 10' })
    await expect(seven).toHaveAttribute('aria-checked', 'true')
    // Clicking the current rating clears it.
    await userEvent.click(seven)
    await expect(args.onChange).toHaveBeenCalledWith('')
  },
}

export const Inline: Story = { args: { value: 4, height: 14, label: 'Rating' } }

export const CssCheck: Story = {
  args: { value: 1 },
  play: async ({ canvas }) => {
    const bar = canvas.getByRole('radio', { name: 'Difficulty 1 of 10' })
    // difficultyLevelColor(1) is hsl(130 65% 50%); the unfilled bars use
    // --mantine-color-default-border, so this fails if Mantine's CSS or the
    // inline style did not apply.
    // eslint-disable-next-line local/no-color-literals -- the resolved value is the point
    await expect(getComputedStyle(bar).backgroundColor).toBe('rgb(45, 210, 72)')
  },
}
