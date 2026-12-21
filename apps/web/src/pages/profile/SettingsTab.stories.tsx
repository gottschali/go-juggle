import type { Meta, StoryObj } from '@storybook/react-vite'
import { signedIn } from '../../../.storybook/msw-handlers'
import { SettingsTab } from './SettingsTab'

const meta = {
  component: SettingsTab,
  tags: ['ai-generated'],
  beforeEach: ({ msw }) => {
    msw.use(signedIn)
  },
} satisfies Meta<typeof SettingsTab>

export default meta
type Story = StoryObj<typeof meta>

export const Settings: Story = {}
