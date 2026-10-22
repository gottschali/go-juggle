import type { Meta, StoryObj } from '@storybook/react-vite'
import { PlaceholderPanel } from './PlaceholderPanel'

const meta = {
  component: PlaceholderPanel,
  tags: ['ai-generated'],
  args: { status: 'Coming soon' },
} satisfies Meta<typeof PlaceholderPanel>

export default meta
type Story = StoryObj<typeof meta>

/** A mini app that isn't built yet. */
export const Default: Story = {}

/** With a line on what it will do. */
export const WithDetails: Story = {
  args: { details: 'Compare two patterns side by side, throw by throw.' },
}
