import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn } from 'storybook/test'
import { activity } from '../../.storybook/msw-handlers'
import { ActivityDay } from './ActivityDay'

const today = new Date()

const meta = {
  component: ActivityDay,
  tags: ['ai-generated'],
  args: {
    date: today,
    day: { date: today.toLocaleDateString('sv'), logs: 3, sessions: 1, seconds: 1500 },
    achievements: [],
    onClose: fn(),
  },
} satisfies Meta<typeof ActivityDay>

export default meta
type Story = StoryObj<typeof meta>

/** A day picked in the activity calendar: the time juggled and every log of it. */
export const WithLogs: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Juggled 25m', { exact: false })).toBeVisible()
    await expect(await canvas.findByText('Cascade')).toBeVisible()
  },
}

/** A day a goal was achieved. */
export const GoalAchieved: Story = { args: { achievements: activity().achievements } }

/** A day without practice. */
export const NoPractice: Story = { args: { day: undefined } }
