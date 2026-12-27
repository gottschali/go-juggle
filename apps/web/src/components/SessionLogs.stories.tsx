import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { cascade, practiceLogs, trick441, trick531 } from '../../.storybook/msw-handlers'
import { SessionLogs } from './SessionLogs'

const [first] = practiceLogs
const runs = (trickId: string, ...values: number[]) =>
  values.map((value, i) => ({
    ...first,
    id: `${trickId.slice(0, -2)}${60 + i}`,
    trickId,
    sumValue: value,
    maxValue: value,
    minValue: value,
    durationSeconds: Math.round(value / 3),
  }))

const meta = {
  component: SessionLogs,
  tags: ['ai-generated'],
  args: {
    tricks: new Map([trick531, trick441, cascade].map((trick) => [trick.id, trick])),
    logs: [
      ...runs(cascade.id, 15, 15, 20, 23, 47),
      ...runs(trick441.id, 43, 43, 41),
      ...runs(trick531.id, 9),
    ],
  },
} satisfies Meta<typeof SessionLogs>

export default meta
type Story = StoryObj<typeof meta>

/** A practice with several runs of a trick, as a watch or the audio counter logs it. */
export const SeveralRuns: Story = {
  play: async ({ canvas, userEvent }) => {
    const line = canvas.getByRole('button', { name: /^Cascade: 5 runs\s*Best 47\s*Mean 24$/ })
    await expect(canvas.queryByText('20 catches in 7s')).toBeNull()
    await userEvent.click(line)
    await expect(canvas.getByText('20 catches in 7s')).toBeVisible()
  },
}

/** Every trick logged once, as typed logs mostly are. */
export const OneEach: Story = { args: { logs: practiceLogs } }

/** So many runs that the bars get thin. */
export const ManyRuns: Story = {
  args: {
    logs: runs(cascade.id, ...Array.from({ length: 40 }, (_, i) => 10 + ((i * 17) % 53))),
  },
}
