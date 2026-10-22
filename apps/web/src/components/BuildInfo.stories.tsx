import type { Meta, StoryObj } from '@storybook/react-vite'
import { BuildInfo } from './BuildInfo'

const meta = {
  component: BuildInfo,
  tags: ['ai-generated'],
} satisfies Meta<typeof BuildInfo>

export default meta
type Story = StoryObj<typeof meta>

/** The sidebar's small print: this build's version, linking to its commit. */
export const Default: Story = {}
