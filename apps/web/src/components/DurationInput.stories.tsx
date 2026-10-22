import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn } from 'storybook/test'
import { DurationInput } from './DurationInput'

const meta = {
  component: DurationInput,
  tags: ['ai-generated'],
  args: { onChange: fn(), label: 'Duration', value: '' },
} satisfies Meta<typeof DurationInput>

export default meta
type Story = StoryObj<typeof meta>

/** Entering a duration: the fields add up to seconds as they're typed. */
export const Empty: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.type(canvas.getByRole('textbox', { name: 'Duration minutes' }), '2')
    await userEvent.type(canvas.getByRole('textbox', { name: 'Duration seconds' }), '30')
    await expect(args.onChange).toHaveBeenLastCalledWith(150)
  },
}

/** A run already logged, shown split into its units. */
export const WithValue: Story = { args: { value: 3725 } }

/** Without an hours field, for runs that never take an hour: minutes may go past 59. */
export const MinutesAndSeconds: Story = { args: { value: 4500, withHours: false } }

/** Borderless, inside another input-like box (the practice log's value field). */
export const Unstyled: Story = {
  args: { value: 95, variant: 'unstyled', size: 'xs', label: undefined, 'aria-label': 'Run' },
}
