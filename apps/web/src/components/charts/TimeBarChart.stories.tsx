import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { TimeBarChart } from './TimeBarChart'

const week = 7 * 86_400_000
const start = new Date('2026-06-01T00:00:00Z').getTime()

const meta = {
  component: TimeBarChart,
  tags: ['ai-generated'],
  args: {
    data: [12, 18, 9, 25, 31, 22, 40, 37].map((value, i) => ({
      t: new Date(start + i * week),
      value,
    })),
    valueLabel: 'sign-ups',
    formatTime: (t: Date) =>
      `Week of ${t.toLocaleDateString('en', { day: 'numeric', month: 'short' })}`,
  },
} satisfies Meta<typeof TimeBarChart>

export default meta
type Story = StoryObj<typeof meta>

/** Weekly sign-ups on the admin page: one series over time as columns. */
export const Weekly: Story = {}

/** The same numbers as a table, for reading exact values or without the chart. */
export const AsTable: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByText('Table'))
    await expect(await canvas.findByRole('table')).toHaveTextContent('Week of Jun 1')
  },
}

/** A short chart, e.g. in a card. */
export const Short: Story = { args: { height: 120 } }
