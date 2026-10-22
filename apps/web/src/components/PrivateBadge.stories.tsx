import type { Meta, StoryObj } from '@storybook/react-vite'
import { PrivateBadge } from './PrivateBadge'

const meta = {
  component: PrivateBadge,
  tags: ['ai-generated'],
} satisfies Meta<typeof PrivateBadge>

export default meta
type Story = StoryObj<typeof meta>

/** On a private list's header. */
export const Default: Story = {}

/** With a tooltip saying who can see it, e.g. the user's own notes on a public trick. */
export const WithTooltip: Story = { args: { tooltip: 'Only you can see your notes' } }
