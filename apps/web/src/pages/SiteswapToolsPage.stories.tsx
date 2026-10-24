import type { Meta, StoryObj } from '@storybook/react-vite'
import SiteswapToolsPage from './SiteswapToolsPage'

const meta = {
  component: SiteswapToolsPage,
  tags: ['ai-generated'],
} satisfies Meta<typeof SiteswapToolsPage>

export default meta
type Story = StoryObj<typeof meta>

/** The Siteswap Tools overview: what a siteswap is, then a card per tool. */
export const Overview: Story = {}
