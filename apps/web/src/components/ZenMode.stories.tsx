import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, within } from 'storybook/test'
import { http, runningSession, signedIn } from '../../.storybook/msw-handlers'
import { ZenMode } from './ZenMode'

const meta = {
  component: ZenMode,
  tags: ['ai-generated'],
  args: { opened: true, onClose: fn(), sessionId: runningSession.id },
  parameters: { activeSession: { session: runningSession } },
} satisfies Meta<typeof ZenMode>

export default meta
type Story = StoryObj<typeof meta>

/** Opened from a running session's plan: it starts on the first trick not yet done. */
export const FromThePlan: Story = {
  play: async ({ canvasElement }) => {
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'))
    await expect(await dialog.findByText('2 of 2 in the plan')).toBeVisible()
    await expect(dialog.getByRole('button', { name: /Start$/ })).toBeVisible()
  },
}

/** A run counted in catches and logged with one tap; the form clears for the next run. */
export const LoggingARun: Story = {
  play: async ({ canvasElement, userEvent }) => {
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'))
    await dialog.findByText('2 of 2 in the plan')
    await userEvent.type(dialog.getByRole('textbox', { name: 'Catches' }), '36')
    await userEvent.click(dialog.getByRole('button', { name: 'Log 36 catches' }))
    await expect(await dialog.findByText('Logged 36 catches.')).toBeVisible()
    await expect(dialog.getByRole('textbox', { name: 'Catches' })).toHaveValue('')
    await expect(dialog.queryByRole('button', { name: 'Add to session plan' })).toBeNull()
  },
}

/** The timer settings open in place of the logging controls, not in another dialog. */
export const Settings: Story = {
  play: async ({ canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body)
    const dialog = within(await body.findByRole('dialog'))
    await userEvent.click(dialog.getByRole('button', { name: 'Timer settings' }))
    await expect(dialog.getByText('Tick while timing')).toBeVisible()
    await expect(body.getAllByRole('dialog')).toHaveLength(1)
  },
}

/** Logging in a session without a plan needs no extra action. */
export const WithoutAPlan: Story = {
  beforeEach: ({ msw }) => {
    msw.use(signedIn)
    msw.use(http.get('/practice-sessions/{id}/plan', ({ response }) => response(200).json([])))
  },
  play: async ({ canvasElement, userEvent }) => {
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'))
    await userEvent.click(await dialog.findByText('531', { exact: true }))
    await userEvent.type(dialog.getByRole('textbox', { name: 'Catches' }), '36')
    await userEvent.click(dialog.getByRole('button', { name: 'Log 36 catches' }))
    await expect(await dialog.findByText('Logged 36 catches.')).toBeVisible()
    await expect(dialog.queryByRole('button', { name: 'Add to session plan' })).toBeNull()
  },
}
