import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, within } from 'storybook/test'
import { SyncStatus } from './SyncStatus'
import type { OutboxEntry } from '../lib/outbox/types'

const entry = (over: Partial<OutboxEntry>): OutboxEntry => ({
  seq: 1,
  userId: 'u',
  group: 's1',
  op: 'log.create',
  path: 'practice-logs',
  method: 'POST',
  state: 'pending',
  createdAt: new Date().toISOString(),
  ...over,
})

const meta = {
  component: SyncStatus,
  tags: ['ai-generated'],
  args: { online: true, needsSignIn: false, onRetry: fn(), onDiscard: fn(), entries: [] },
} satisfies Meta<typeof SyncStatus>

export default meta
type Story = StoryObj<typeof meta>

/** Everything is on the server: the header shows nothing. */
export const Synced: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('button')).toBeNull()
  },
}

/** Offline after logging in a gym basement: the writes wait on the device. */
export const Offline: Story = {
  args: {
    online: false,
    entries: [entry({ seq: 1 }), entry({ seq: 2, op: 'session.end', group: 's1' })],
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Sync: Offline, 2 to sync' })).toBeVisible()
  },
}

/** Back online with writes still going out. */
export const Sending: Story = {
  args: { entries: [entry({ seq: 1 })] },
}

/** The server refused a write (its trick was deleted meanwhile): the user can retry or discard it. */
export const Refused: Story = {
  args: {
    entries: [
      entry({
        seq: 1,
        state: 'parked',
        error: { status: 404, detail: 'trick not found' },
      }),
      entry({ seq: 2, op: 'session.end' }),
    ],
  },
  play: async ({ canvas, canvasElement, userEvent, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: /refused/ }))
    const body = within(canvasElement.ownerDocument.body)
    await expect(await body.findByText('trick not found')).toBeVisible()
    await userEvent.click(body.getByRole('button', { name: 'Discard' }))
    await expect(args.onDiscard).toHaveBeenCalledWith(1)
  },
}

/** The sign-in expired while writes were waiting. */
export const SignInExpired: Story = {
  args: { needsSignIn: true, entries: [entry({ seq: 1 })] },
}
