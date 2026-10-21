import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, within } from 'storybook/test'
import { PatternValidityIcon } from './PatternValidityIcon'

const meta = {
  component: PatternValidityIcon,
  tags: ['ai-generated'],
} satisfies Meta<typeof PatternValidityIcon>

export default meta
type Story = StoryObj<typeof meta>

export const Valid: Story = { args: { valid: true } }

export const Invalid: Story = {
  args: { valid: false, error: 'Collision at beat 2' },
  play: async ({ canvas, canvasElement, userEvent, args }) => {
    await userEvent.hover(canvas.getByLabelText('Invalid siteswap'))
    // The tooltip renders in a portal on document.body.
    const body = within(canvasElement.ownerDocument.body)
    await expect(await body.findByRole('tooltip')).toHaveTextContent(args.error!)
  },
}

export const InvalidWithoutMessage: Story = { args: { valid: false } }
