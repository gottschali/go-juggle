import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, within } from 'storybook/test'
import { ListIconSelect } from './ListIconSelect'

const meta = {
  component: ListIconSelect,
  tags: ['ai-generated'],
  args: { onChange: fn(), w: 260 },
} satisfies Meta<typeof ListIconSelect>

export default meta
type Story = StoryObj<typeof meta>

/** Picking an icon for a list; each option is drawn with its icon. */
export const Picking: Story = {
  args: { defaultValue: 'ListBullets' },
  play: async ({ canvas, canvasElement, userEvent, args }) => {
    await userEvent.click(canvas.getByRole('combobox', { name: 'Icon' }))
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.click(await body.findByRole('option', { name: 'Number 3' }))
    await expect(args.onChange).toHaveBeenCalledWith('NumberCircleThree', expect.anything())
  },
}

/** Disabled, as in the list form while an emoji is typed instead. */
export const Disabled: Story = { args: { value: 'Star', disabled: true } }
