import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, waitFor, within } from 'storybook/test'
import {
  communityBox,
  http,
  practiceLogs,
  runningSession,
  trick441,
  trick531,
  signedIn,
} from '../../.storybook/msw-handlers'
import { LogPracticeForm } from './LogPracticeForm'

const meta = {
  component: LogPracticeForm,
  tags: ['ai-generated'],
  args: { onLogged: fn() },
} satisfies Meta<typeof LogPracticeForm>

export default meta
type Story = StoryObj<typeof meta>

/**
 * On a trick's page during a session: the log goes into the running
 * session without being asked.
 */
export const OnATrickDuringASession: Story = {
  args: { trickId: trick531.id, siteswap: trick531.siteswap },
  parameters: { activeSession: { session: runningSession } },
  play: async ({ canvas, userEvent, args, msw }) => {
    let sent: { sessionId?: string; maxValue?: number } = {}
    msw.use(
      http.post('/practice-logs', async ({ request }) => {
        sent = await request.clone().json()
      }),
    )
    await userEvent.type(canvas.getByRole('textbox', { name: 'Catches' }), '42')
    await userEvent.click(canvas.getByRole('button', { name: 'Log' }))
    await waitFor(() => expect(args.onLogged).toHaveBeenCalled())
    await expect(sent).toMatchObject({ sessionId: runningSession.id, maxValue: 42 })
  },
}

/** An off-plan log goes straight into the active session. */
export const OffPlanDuringASession: Story = {
  args: { trickId: communityBox.id, siteswap: communityBox.siteswap },
  parameters: { activeSession: { session: runningSession } },
  play: async ({ canvas, canvasElement, userEvent, args, msw }) => {
    let sent: { sessionId?: string; trickId?: string } = {}
    msw.use(
      http.post('/practice-logs', async ({ request, response }) => {
        const input = await request.json()
        sent = input
        return response(201).json({ ...practiceLogs[0], ...input })
      }),
    )
    await userEvent.type(canvas.getByRole('textbox', { name: 'Catches' }), '42')
    await userEvent.click(canvas.getByRole('button', { name: 'Log' }))
    await waitFor(() => expect(args.onLogged).toHaveBeenCalled())
    await expect(sent).toMatchObject({ sessionId: runningSession.id, trickId: communityBox.id })
    const body = within(canvasElement.ownerDocument.body)
    await expect(body.queryByRole('button', { name: 'Add to session plan' })).toBeNull()
  },
}

/** Without a fixed trick, as on the practice log: pick the trick first. */
export const PickingATrick: Story = {}

/**
 * The trick's bar is a time, so the form starts on duration: a log in the
 * other metric wouldn't count towards it, and says so.
 */
export const TrickWithADurationBar: Story = {
  beforeEach: ({ msw }) => {
    msw.use(signedIn)
  },
  args: { trickId: trick441.id, siteswap: trick441.siteswap },
  play: async ({ canvas, userEvent }) => {
    // Once the bars have loaded.
    await waitFor(() => expect(canvas.getByRole('radio', { name: 'Duration' })).toBeChecked())
    await userEvent.click(canvas.getByText('Catches'))
    await expect(await canvas.findByText(/won't count towards it/)).toBeVisible()
  },
}
