import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { PageFooter } from './PageFooter'

const meta = {
  component: PageFooter,
  tags: ['ai-generated'],
} satisfies Meta<typeof PageFooter>

export default meta
type Story = StoryObj<typeof meta>

/** The bottom of every page: the static pages, who made this and the version. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: 'About' })).toBeVisible()
  },
}
