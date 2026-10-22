import type { Meta, StoryObj } from '@storybook/react-vite'
import { http } from 'msw'
import { expect, waitFor, within } from 'storybook/test'
import {
  endedSession,
  forgottenSession,
  pausedSession,
  runningSession,
} from '../../.storybook/msw-handlers'
import { SessionControls } from './SessionControls'

const meta = {
  component: SessionControls,
  tags: ['ai-generated'],
  args: { session: runningSession },
} satisfies Meta<typeof SessionControls>

export default meta
type Story = StoryObj<typeof meta>

/** On a running session's page: pause, or end it now. */
export const Running: Story = {
  play: async ({ canvas, userEvent, msw }) => {
    let paused = false
    msw.use(
      http.patch('/api/v1/practice-sessions/:id/pause', () => {
        paused = true
      }),
    )
    await userEvent.click(canvas.getByRole('button', { name: 'Pause' }))
    await waitFor(() => expect(paused).toBe(true))
  },
}

/** Paused: resume picks the clock up again. */
export const Paused: Story = { args: { session: pausedSession } }

/** Left running for hours: ending it asks when, instead of ending it now. */
export const Forgotten: Story = {
  args: { session: forgottenSession },
  parameters: {
    activeSession: {
      session: forgottenSession,
      forgotten: true,
      suggestedEnd: new Date(Date.now() - 4 * 3_600_000),
    },
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'End session' }))
    const body = within(canvasElement.ownerDocument.body)
    await expect(
      await body.findByRole('dialog', { name: 'When did your session end?' }),
    ).toBeVisible()
  },
}

/** An ended session has nothing to control. */
export const Ended: Story = { args: { session: endedSession } }
