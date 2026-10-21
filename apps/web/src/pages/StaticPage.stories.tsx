import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { StaticPage } from './StaticPage'

const meta = {
  component: StaticPage,
  tags: ['ai-generated'],
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof StaticPage>

export default meta
type Story = StoryObj<typeof meta>

export const About: Story = {
  args: { name: 'about' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 1, name: 'About' })).toBeVisible()
  },
}

export const Privacy: Story = { args: { name: 'privacy' } }

export const Changelog: Story = { args: { name: 'changelog' } }

export const Jif: Story = { args: { name: 'jif' } }
