import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, within } from 'storybook/test'
import { propUsageKey } from '../hooks/usePropUsage'
import { PropPicker } from './PropPicker'

const meta = {
  component: PropPicker,
  tags: ['ai-generated'],
  args: { value: null, onChange: fn() },
  // Each story starts from no picks at all, so one story's picks don't
  // reorder the next.
  beforeEach: () => localStorage.removeItem(propUsageKey),
} satisfies Meta<typeof PropPicker>

export default meta
type Story = StoryObj<typeof meta>

/** A new user: balls and clubs up front, the other props in the menu. */
export const FirstUse: Story = {}

/** A log on clubs being edited: the prop it has is highlighted. */
export const Selected: Story = { args: { value: 'clubs' } }

/**
 * Picking a prop from the menu: it moves up front, highlighted, and the last
 * prop there goes into the menu. The pick is counted towards the ranking.
 */
export const PickFromMenu: Story = {
  args: { value: 'balls' },
  play: async ({ canvas, canvasElement, args, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'More props' }))
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.click(await body.findByRole('menuitem', { name: 'Poi' }))
    await expect(args.onChange).toHaveBeenCalledWith('poi')
    await expect(canvas.getByRole('radio', { name: 'Poi' })).toBeInTheDocument()
    await expect(canvas.queryByRole('radio', { name: 'Clubs' })).not.toBeInTheDocument()
    await expect(JSON.parse(localStorage.getItem(propUsageKey) ?? '{}')).toEqual({ poi: 1 })
  },
}

/** Someone who mostly logs poi and rings: those come first, balls and clubs go into the menu. */
export const MostUsedFirst: Story = {
  beforeEach: () => localStorage.setItem(propUsageKey, JSON.stringify({ poi: 9, rings: 4 })),
  play: async ({ canvas }) => {
    const shown = canvas.getAllByRole('radio').map((radio) => radio.getAttribute('value'))
    await expect(shown).toEqual(['poi', 'rings'])
  },
}

/** Any other prop, under the triangle, is called Miscellaneous. */
export const Miscellaneous: Story = { args: { value: 'other' } }
