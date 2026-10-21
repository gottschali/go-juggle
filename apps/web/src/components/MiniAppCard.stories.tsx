import { Text } from '@mantine/core'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { MiniAppCard } from './MiniAppCard'

const meta = {
  component: MiniAppCard,
  tags: ['ai-generated'],
  args: {
    title: 'Siteswap Info',
    description: 'Analyze a siteswap pattern',
    children: <Text size="sm">Props, period, states and more for any pattern.</Text>,
    actionTo: '/apps/info',
  },
} satisfies Meta<typeof MiniAppCard>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: 'Open' })).toHaveAttribute('href', '/apps/info')
  },
}

export const WithStatus: Story = { args: { status: 'Beta', actionLabel: 'Try it' } }

export const Collapsed: Story = {
  args: { defaultCollapsed: true },
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.queryByText(/Props, period/)).not.toBeInTheDocument()
    await userEvent.click(canvas.getByRole('button', { name: 'Expand' }))
    await expect(canvas.getByText(/Props, period/)).toBeVisible()
  },
}
