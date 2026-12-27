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

/** Opened with the keyboard, a dropdown starts at its current choice, not at its top. */
export const OpenedWithTheKeyboard: Story = {
  args: { value: [{ key: 'period', direction: 'desc' }] },
  play: async ({ canvas, canvasElement, userEvent }) => {
    canvas.getAllByRole('combobox')[0].focus()
    await userEvent.keyboard('{ArrowDown}')
    const chosen = canvasElement.ownerDocument.querySelector('[data-combobox-selected]')
    await expect(chosen).toHaveTextContent('Period')
  },
}

/** Nothing picked: only the fixed notation tiebreaker applies. */
export const Empty: Story = { args: { value: [] } }
