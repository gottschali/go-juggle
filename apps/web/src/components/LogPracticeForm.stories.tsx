import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, waitFor, within } from 'storybook/test'
import {
  http,
  planEntries,
  planEntryBody,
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

/** After an off-plan log, the trick can be added to the session's plan. */
export const OffPlanDuringASession = {
  args: { trickId: trick531.id, siteswap: trick531.siteswap },
  parameters: { activeSession: { session: runningSession } },
  beforeEach: ({ msw }) => {
    const entries = [planEntryBody(planEntries[0])]
    msw.use(
      http.get('/practice-sessions/{id}/plan', ({ response }) => response(200).json(entries)),
      http.post('/practice-sessions/{id}/plan', async ({ request, params, response }) => {
        const input = await request.json()
        expect(params.id).toBe(runningSession.id)
        expect(input).toMatchObject({ kind: 'trick', trickId: trick531.id })
        const entry = { ...planEntryBody(planEntries[1]), id: input.id }
        entries.push(entry)
        return response(201).json(entry)
      }),
    )
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.type(canvas.getByRole('textbox', { name: 'Catches' }), '42')
    await userEvent.click(canvas.getByRole('button', { name: 'Log' }))
    const addToPlan = await body.findByRole('button', { name: 'Add to session plan' })
    await waitFor(() => expect(addToPlan).toBeVisible())
  },
} satisfies Story

/** Accepting the offer adds the logged trick and dismisses the action. */
export const AddingToTheSessionPlan: Story = {
  ...OffPlanDuringASession,
  play: async (context) => {
    await OffPlanDuringASession.play(context)
    const { canvasElement, userEvent } = context
    const body = within(canvasElement.ownerDocument.body)
    const addToPlan = body.getByRole('button', { name: 'Add to session plan' })
    await userEvent.click(addToPlan)
    await waitFor(() => expect(addToPlan).not.toBeInTheDocument())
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
