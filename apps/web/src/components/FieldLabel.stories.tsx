import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, within } from 'storybook/test'
import { FieldLabel } from './FieldLabel'

const meta = {
  component: FieldLabel,
  tags: ['ai-generated'],
} satisfies Meta<typeof FieldLabel>

export default meta
type Story = StoryObj<typeof meta>

/**
 * The Graph app's Max distance: the label, and what the distance counts
 * behind the info icon, shown on hover, focus or a tap.
 */
export const WithHint: Story = {
  args: {
    fieldId: 'max-distance',
    label: 'Max distance',
    hintLabel: 'About max distance',
    hint: 'Throws away from that state, in either direction.',
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.tab()
    await expect(canvas.getByRole('button', { name: 'About max distance' })).toHaveFocus()
    const body = within(canvasElement.ownerDocument.body)
    await expect(await body.findByRole('tooltip')).toHaveTextContent('Throws away from that state')
  },
}
