import type { Meta, StoryObj } from '@storybook/react-vite'
import { http } from 'msw'
import { expect, fn, waitFor } from 'storybook/test'
import { runningSession, trick441, trick531 } from '../../.storybook/msw-handlers'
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
      http.post('/api/v1/practice-logs', async ({ request }) => {
        sent = (await request.clone().json()) as typeof sent
      }),
    )
    await userEvent.type(canvas.getByRole('textbox', { name: 'Catches' }), '42')
    await userEvent.click(canvas.getByRole('button', { name: 'Log' }))
    await waitFor(() => expect(args.onLogged).toHaveBeenCalled())
    await expect(sent).toMatchObject({ sessionId: runningSession.id, maxValue: 42 })
  },
}

/** Without a fixed trick, as on the practice log: pick the trick first. */
export const PickingATrick: Story = {}

/**
 * The trick's bar is a time, so the form starts on duration: a log in the
 * other metric wouldn't count towards it, and says so.
 */
export const TrickWithADurationBar: Story = {
  args: { trickId: trick441.id, siteswap: trick441.siteswap },
  play: async ({ canvas, userEvent }) => {
    // Once the bars have loaded.
    await waitFor(() => expect(canvas.getByRole('radio', { name: 'Duration' })).toBeChecked())
    await userEvent.click(canvas.getByText('Catches'))
    await expect(await canvas.findByText(/won't count towards it/)).toBeVisible()
  },
}
