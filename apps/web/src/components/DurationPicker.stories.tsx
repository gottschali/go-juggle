import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, within } from 'storybook/test'
import { DurationPicker } from './DurationPicker'

const meta = {
  component: DurationPicker,
  tags: ['ai-generated'],
  args: { onChange: fn(), withHours: true, size: 'sm', value: 95 },
} satisfies Meta<typeof DurationPicker>

export default meta
type Story = StoryObj<typeof meta>

/**
 * What DurationInput shows on a touch screen: a button with the duration,
 * opening reels and common durations instead of small fields to type in.
 */
export const OnATouchScreen: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Duration 1m 35s' }))
    await expect(await within(canvasElement.ownerDocument.body).findByRole('dialog')).toBeVisible()
  },
}

/** Nothing entered yet. */
export const Empty: Story = { args: { value: '' } }

/** Minutes and seconds only. */
export const WithoutHours: Story = { args: { value: 600, withHours: false } }

/** Typing the whole duration in seconds into the field at the top: the reels follow, Enter takes it. */
export const TypedInSeconds: Story = {
  args: { value: '' },
  play: async ({ args, canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Duration' }))
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'))
    const field = dialog.getByRole('textbox', { name: 'Duration in seconds' })
    await userEvent.click(field)
    await userEvent.type(field, '90')
    await expect(field).toHaveValue('90')
    await userEvent.type(field, '{Enter}')
    await expect(args.onChange).toHaveBeenCalledWith(90)
  },
}
