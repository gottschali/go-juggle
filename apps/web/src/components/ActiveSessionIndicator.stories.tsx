import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, within } from 'storybook/test'
import { forgottenSession, pausedSession, runningSession } from '../../.storybook/msw-handlers'
import { ActiveSessionIndicator } from './ActiveSessionIndicator'

const meta = {
  component: ActiveSessionIndicator,
  tags: ['ai-generated'],
} satisfies Meta<typeof ActiveSessionIndicator>

export default meta
type Story = StoryObj<typeof meta>

/** In the header while a session runs: the time practiced, linking to the session. */
export const Running: Story = {
  parameters: { activeSession: { session: runningSession } },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const link = canvas.getByRole('link', { name: /^Go to the running practice session, / })
    // Counted from its start, however long ago a run of all stories made it.
    const [, minutes, seconds] = /(\d+):(\d\d)/.exec(link.textContent!)!
    const shown = Number(minutes) * 60 + Number(seconds)
    const elapsed = (Date.now() - Date.parse(runningSession.startedAt)) / 1000
    await expect(Math.abs(elapsed - shown)).toBeLessThan(2)
    // Dismissing the badge asks to end the session, which is what would go away.
    await userEvent.click(canvas.getByRole('button', { name: 'End this session' }))
    const body = within(canvasElement.ownerDocument.body)
    await expect(await body.findByRole('dialog', { name: 'End this session?' })).toBeVisible()
  },
}

/** Paused: a still gray dot, the clock stopped. */
export const Paused: Story = { parameters: { activeSession: { session: pausedSession } } }

/** A session left running for hours: asks when it ended. */
export const Forgotten: Story = {
  parameters: {
    activeSession: {
      session: forgottenSession,
      forgotten: true,
      suggestedEnd: new Date(Date.now() - 4 * 3_600_000),
    },
  },
}

/** No session: nothing in the header. */
export const NoSession: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('link')).not.toBeInTheDocument()
  },
}
