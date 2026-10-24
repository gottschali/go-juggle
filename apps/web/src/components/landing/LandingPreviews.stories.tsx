import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { LearnPreview, OrganizePreview, PracticePreview } from './LandingPreviews'

const meta = {
  component: LearnPreview,
  tags: ['ai-generated'],
} satisfies Meta<typeof LearnPreview>

export default meta
type Story = StoryObj<typeof meta>

/**
 * Beside the landing page's Learn section: the siteswap tools on 531, one
 * at a time. Picking one stops them taking turns.
 */
export const Learn: Story = {
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.getByLabelText('Siteswap pattern')).toHaveValue('531')
    await userEvent.click(canvas.getByText('Graph'))
    await expect(
      canvas.getAllByRole('img', { name: /state graph of 3 balls/ }).length,
    ).toBeGreaterThan(0)
  },
}

/** Beside the Organize section: an example trick list. */
export const Organize: Story = { render: () => <OrganizePreview /> }

/** Beside the Practice section: the streak and calendar, with a made-up year. */
export const Practice: Story = { render: () => <PracticePreview /> }
