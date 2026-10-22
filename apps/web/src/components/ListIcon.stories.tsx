import type { Meta, StoryObj } from '@storybook/react-vite'
import { ListIcon } from './ListIcon'

const meta = {
  component: ListIcon,
  tags: ['ai-generated'],
  args: { size: 32 },
} satisfies Meta<typeof ListIcon>

export default meta
type Story = StoryObj<typeof meta>

/** A list whose icon is one of the app's icons, picked in the list form. */
export const Named: Story = { args: { name: 'NumberCircleThree' } }

/** A single emoji or character, drawn as text: what a project's icon used to be. */
export const Emoji: Story = { args: { name: '🎪' } }

/** No icon, or a name the app doesn't know: the plain bullet list. */
export const Fallback: Story = { args: { name: null } }
