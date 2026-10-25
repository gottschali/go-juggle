import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, within } from 'storybook/test'
import { CreatableSelect } from './CreatableSelect'

const meta = {
  component: CreatableSelect,
  tags: ['ai-generated'],
  args: {
    data: [
      { value: 'cascade', label: 'Cascade' },
      { value: 'mills', label: 'Mills Mess' },
      { value: 'shower', label: 'Shower' },
      { value: 'box', label: 'Box' },
    ],
    value: null,
    onSelect: fn(),
    onCreate: fn(),
    placeholder: 'Pick or create a trick',
    'aria-label': 'Trick',
  },
} satisfies Meta<typeof CreatableSelect>

export default meta
type Story = StoryObj<typeof meta>

/** Typing a name nothing matches offers to create it, rather than clearing the input. */
export const CreatingNew: Story = {
  play: async ({ canvas, canvasElement, userEvent, args }) => {
    await userEvent.type(canvas.getByPlaceholderText('Pick or create a trick'), 'Rubenstein')
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.click(await body.findByText(/Create/))
    await expect(args.onCreate).toHaveBeenCalledWith('Rubenstein')
  },
}

/** An existing option already chosen. */
export const Selected: Story = { args: { value: 'mills' } }

/** Long option lists show only the first few until something is typed. */
export const Limited: Story = { args: { initialLimit: 2, onAdvancedSearch: fn() } }
