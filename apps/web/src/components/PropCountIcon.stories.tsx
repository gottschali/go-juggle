import type { Meta, StoryObj } from '@storybook/react-vite'
import { PropCountIcon } from './PropCountIcon'

const meta = {
  component: PropCountIcon,
  tags: ['ai-generated'],
  args: { count: 3, size: 48 },
} satisfies Meta<typeof PropCountIcon>

export default meta
type Story = StoryObj<typeof meta>

/** Few props: big balls, as on a three-ball cascade's page. */
export const Three: Story = {}

/** Five to nine props are laid out like a die's faces. */
export const Seven: Story = { args: { count: 7 } }

/** Ten props or more: an asterisk, "many", rather than a crowd of dots. */
export const Many: Story = { args: { count: 12 } }
