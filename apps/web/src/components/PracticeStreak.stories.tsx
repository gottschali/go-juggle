import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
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
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Practiced today.', { exact: false })).toBeVisible()
  },
}

/** A streak that ends tonight unless something is logged. */
export const AtRisk: Story = {
  args: { streak: { current: 3, longest: 21, practicedToday: false } },
}

/** No streak: the nudge to start one. */
export const NoStreak: Story = {
  args: { streak: { current: 0, longest: 1, practicedToday: false } },
}
