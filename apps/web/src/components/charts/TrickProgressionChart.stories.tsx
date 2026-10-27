import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import type { PracticeLog, TrickRate } from '../../api/types'
import { TrickProgressionChart } from './TrickProgressionChart'

const day = 86_400_000
const start = new Date('2026-08-01T17:00:00Z').getTime()

/** A run on day `d` of `value`, catches unless said otherwise. */
const run = (d: number, value: number, metric: 'catches' | 'duration' = 'catches'): PracticeLog => {
  const at = new Date(start + d * day).toISOString()
  return {
    id: `log-${d}-${value}-${metric}`,
    trickId: 'trick',
    sessionId: null,
    metric,
    grain: 'observation',
    attempts: 1,
    sumValue: value,
    maxValue: value,
    minValue: value,
    side: null,
    durationSeconds: null,
    performedAt: at,
    createdAt: at,
    updatedAt: at,
  }
}

const rate: TrickRate = {
  catchesPerMinute: 150,
  source: 'pattern',
  pattern: 150,
  runs: null,
  runsMeasured: 0,
  manual: null,
  minSeconds: 10,
  minEstimateSeconds: 60,
}

// Two or three runs a session, a session every two or three days, climbing with some noise.
const noise = [0, 9, -6, 4, -11, 7, -3, 12, -8, 2, 5, -4, 10, -7, 3, -2, 8, -9]
const rising = noise.flatMap((n, i) => {
  const d = Math.round(i * 2.5)
  const level = 40 + i * 6 + n
  return [run(d, level), run(d, Math.round(level * 0.7)), run(d, Math.round(level * 0.5))]
})

const meta = {
  component: TrickProgressionChart,
  tags: ['ai-generated'],
  args: { logs: rising, rate },
} satisfies Meta<typeof TrickProgressionChart>

export default meta
type Story = StoryObj<typeof meta>

/**
 * Opened from a trick's records card: a trick that is improving, with the
 * trend run on ahead and the prediction it makes under the chart.
 */
export const Rising: Story = {
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/At this rate/)).toBeInTheDocument()
  },
}

/** A record set early that the days since have not come back to: no trend to extend. */
export const Plateau: Story = {
  args: {
    logs: noise.map((n, i) => run(i * 3, i === 3 ? 140 : 100 + n)),
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/No clear trend/)).toBeInTheDocument()
  },
}

/** A trick practised on only a few days: the chart without a trend, and what it needs for one. */
export const FewDays: Story = {
  args: { logs: [run(0, 20), run(2, 35), run(5, 31)] },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/A trend shows from/)).toBeInTheDocument()
  },
}

/** A trick logged both in catches and timed, read in either through its rate. */
export const CatchesAndTime: Story = {
  args: {
    logs: [
      ...rising.slice(0, 27),
      ...[60, 75, 70, 90, 95].map((s, i) => run(45 + i * 2, s, 'duration')),
    ],
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByText('Time'))
    await userEvent.click(canvas.getByText('Table'))
    await expect(await canvas.findByRole('table')).toHaveTextContent('1m 35s')
  },
}
