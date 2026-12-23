import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, within } from 'storybook/test'
import { PracticeStreak } from './PracticeStreak'

const meta = {
  component: PracticeStreak,
  tags: ['ai-generated'],
} satisfies Meta<typeof PracticeStreak>

export default meta
type Story = StoryObj<typeof meta>

/** Practiced today: the streak is safe. */
export const PracticedToday: Story = {
  args: { streak: { current: 4, longest: 21, practicedToday: true } },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.hover(canvas.getByText('4 day streak'))
    const body = within(canvasElement.ownerDocument.body)
    await expect(await body.findByText('Practiced today. Longest: 21 days.')).toBeVisible()
  },
}

/** A streak that ends tonight unless something is logged. */
export const AtRisk: Story = {
  args: { streak: { current: 3, longest: 21, practicedToday: false } },
}

/** No streak: the flame is out, and the tooltip nudges to start one. */
export const NoStreak: Story = {
  args: { streak: { current: 0, longest: 1, practicedToday: false } },
}
