import type { Meta, StoryObj } from '@storybook/react-vite'
import { JugglingLoader } from './JugglingLoader'

const meta = {
  component: JugglingLoader,
  tags: ['ai-generated'],
} satisfies Meta<typeof JugglingLoader>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = { args: { message: 'Loading siteswap engine...' } }

export const Generating: Story = { args: { message: 'Generating patterns...' } }
