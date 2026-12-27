import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn } from 'storybook/test'
import { activity, milestoneGoal, practiceLogs, signedIn } from '../../.storybook/msw-handlers'
import { ActivityDay } from './ActivityDay'

// The day of the log the first story looks for: minutes old, so yesterday's
// just after midnight.
const practiced = new Date(practiceLogs[1].performedAt)

const meta = {
  component: ActivityDay,
  tags: ['ai-generated'],
  args: {
    date: practiced,
    day: { date: practiced.toLocaleDateString('sv'), logs: 3, sessions: 1, seconds: 1500 },
    achievements: [],
    onClose: fn(),
  },
} satisfies Meta<typeof ActivityDay>

export default meta
type Story = StoryObj<typeof meta>

/** A day picked in the activity calendar: the time juggled and every log of it. */
export const WithLogs: Story = {
  beforeEach: ({ msw }) => {
    msw.use(signedIn)
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Juggled 25m', { exact: false })).toBeVisible()
    await expect(await canvas.findByText('Cascade')).toBeVisible()
  },
}

/** A day a goal was achieved. */
export const GoalAchieved: Story = { args: { achievements: activity().achievements } }

/** A day a milestone was reached: in bold, with its trophy, apart from the plain goals. */
export const MilestoneReached: Story = {
  args: {
    achievements: [
      { date: practiced.toLocaleDateString('sv'), goal: milestoneGoal },
      ...activity().achievements,
    ],
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('img', { name: 'Milestone' })).toBeVisible()
  },
}

/** A day without practice. */
export const NoPractice: Story = { args: { day: undefined } }
