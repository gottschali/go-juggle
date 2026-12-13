import type { Meta, StoryObj } from '@storybook/react-vite'
import { UserAvatar } from './UserAvatar'

const meta = {
  component: UserAvatar,
  tags: ['ai-generated'],
  args: { username: 'gottschali', name: 'Gottschali' },
} satisfies Meta<typeof UserAvatar>

export default meta
type Story = StoryObj<typeof meta>

/** Beside a name in a byline: one initial for a one-word name. */
export const Default: Story = {}

/** A two-word name gets two initials; the color still comes from the username. */
export const TwoInitials: Story = { args: { username: 'ada_l', name: 'Ada Lovelace' } }

/** Large, at the top of an author's page. */
export const Large: Story = { args: { size: 64 } }

/** A public profile with a picture shows the picture instead of the initials. */
export const WithPicture: Story = {
  args: {
    size: 48,
    src: 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"%3E%3Crect width="1" height="1" fill="teal"/%3E%3C/svg%3E',
  },
}
