import type { Meta, StoryObj } from '@storybook/react-vite'
import { AppVersionSettings } from './AppVersionSettings'

const meta = {
  component: AppVersionSettings,
  tags: ['ai-generated'],
} satisfies Meta<typeof AppVersionSettings>

export default meta
type Story = StoryObj<typeof meta>

/** On the profile's settings: the running version, a way to fetch a newer one, the static pages. */
export const Default: Story = {}
