import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, within } from 'storybook/test'
import { defaultGeneratorFilters } from '../lib/generatorFilters'
import { HEIGHT_MUST } from '../lib/heightStates'
import { GeneratorFilterDialog } from './GeneratorFilterDialog'

const meta = {
  component: GeneratorFilterDialog,
  tags: ['ai-generated'],
  args: {
    opened: true,
    onClose: fn(),
    onChange: fn(),
    value: defaultGeneratorFilters,
    minHeight: 0,
    maxHeight: 7,
  },
} satisfies Meta<typeof GeneratorFilterDialog>

export default meta
type Story = StoryObj<typeof meta>

/**
 * As the generator first opens it: prime patterns without repeats, no 0
 * or 2. Nothing differs from the defaults, so Reset is greyed out.
 */
export const Defaults: Story = {
  play: async ({ canvasElement }) => {
    const dialog = await within(canvasElement.ownerDocument.body).findByRole('dialog', {
      name: 'Generator filters',
    })
    await expect(within(dialog).getByRole('button', { name: 'Reset' })).toBeDisabled()
  },
}

/**
 * After widening the search to composite patterns with repeats, sync
 * patterns, a must-have 7 and multiplex: Reset puts back the defaults
 * rather than clearing every filter.
 */
export const Changed: Story = {
  args: {
    value: {
      ...defaultGeneratorFilters,
      prime: 'include',
      repeated: 'include',
      sync: 'include',
      heights: { ...defaultGeneratorFilters.heights, 7: HEIGHT_MUST },
      multiplex: 2,
    },
  },
  play: async ({ canvasElement, userEvent, args }) => {
    const dialog = await within(canvasElement.ownerDocument.body).findByRole('dialog', {
      name: 'Generator filters',
    })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Reset' }))
    await expect(args.onChange).toHaveBeenCalledWith(defaultGeneratorFilters)
  },
}
