import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { nothingYet } from '../../.storybook/msw-handlers'
import { PracticeActivity } from './PracticeActivity'

const meta = {
  component: PracticeActivity,
  tags: ['ai-generated'],
} satisfies Meta<typeof PracticeActivity>

export default meta
type Story = StoryObj<typeof meta>

/** The profile's year of practice: the streak above the calendar. */
export const AYear: Story = {
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole('img', { name: 'Practice activity calendar' }),
    ).toBeVisible()
    await expect(canvas.getByText('4 day streak')).toBeVisible()
  },
}

/** A new account. */
export const NothingYet: Story = {
  beforeEach: ({ msw }) => {
    msw.use(...nothingYet)
  },
}
