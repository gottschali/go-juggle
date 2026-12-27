import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { http, plans, signedIn, watch } from '../../.storybook/msw-handlers'
import type { PlanWatch } from '../api/types'
import { SendToWatch } from './SendToWatch'

const withState = (state: PlanWatch) => [
  signedIn,
  http.get('/devices', ({ response }) => response(200).json([watch])),
  http.get('/practice-plans/{id}/watch', ({ response }) => response(200).json(state)),
]
const notSent: PlanWatch = { sentAt: null, fetchedAt: null, changed: false }
const sent: PlanWatch = { ...notSent, sentAt: '2026-12-27T10:00:00Z' }
const fetched: PlanWatch = { ...sent, fetchedAt: '2026-12-27T10:05:00Z' }

const meta = {
  component: SendToWatch,
  tags: ['ai-generated'],
  args: { planId: plans[0].id },
} satisfies Meta<typeof SendToWatch>

export default meta
type Story = StoryObj<typeof meta>

/** Sending it: from then on it waits for the watch, which nothing can push to. */
export const Send: Story = {
  beforeEach({ msw }) {
    msw.use(
      ...withState(notSent),
      http.put('/practice-plans/{id}/watch', ({ response }) => response(200).json(sent)),
    )
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Send to watch' }))
    await expect(await canvas.findByText(/Waiting for your watch/)).toBeVisible()
  },
}

/** The watch has it. */
export const Fetched: Story = {
  beforeEach({ msw }) {
    msw.use(...withState(fetched))
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/Your watch fetched it/)).toBeVisible()
  },
}

/** The plan was edited after the watch fetched it. */
export const ChangedSince: Story = {
  beforeEach({ msw }) {
    msw.use(...withState({ ...fetched, changed: true }))
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/Changed since/)).toBeVisible()
  },
}
