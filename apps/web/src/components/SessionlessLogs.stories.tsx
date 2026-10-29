import type { Meta, StoryObj } from '@storybook/react-vite'
import { http, HttpResponse } from 'msw'
import { expect, waitFor } from 'storybook/test'
import {
  cascade,
  millsMess,
  nothingYet,
  runningSession,
  sessionlessLogs,
} from '../../.storybook/msw-handlers'
import { SessionlessLogs } from './SessionlessLogs'

const meta = {
  component: SessionlessLogs,
  tags: ['ai-generated'],
  args: {
    session: runningSession,
    trickNames: new Map([
      [millsMess.id, "Mills' Mess"],
      [cascade.id, 'Cascade'],
    ]),
  },
} satisfies Meta<typeof SessionlessLogs>

export default meta
type Story = StoryObj<typeof meta>

/** On a session started after some practice was logged: each log can be taken in, or all at once. */
export const WithLogs: Story = {
  play: async ({ canvas, userEvent, msw }) => {
    let sent: string[] = []
    msw.use(
      http.post<{ id: string }, { logIds: string[] }>(
        '/api/v1/practice-sessions/:id/logs',
        async ({ request }) => {
          sent = (await request.json()).logIds
          return HttpResponse.json([])
        },
      ),
    )
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Add the Cascade log to this session' }),
    )
    await waitFor(() => expect(sent).toEqual([sessionlessLogs[1].id]))
    await userEvent.click(canvas.getByRole('button', { name: 'Add all to this session' }))
    await waitFor(() => expect(sent).toEqual(sessionlessLogs.map((l) => l.id)))
  },
}

/** Nothing was logged outside a session that day, so the block is not shown at all. */
export const NoneToAdd: Story = {
  beforeEach: ({ msw }) => {
    msw.use(...nothingYet)
  },
}

/** The server refuses the log, e.g. a summary beside the session's own observations of that trick. */
export const Refused: Story = {
  beforeEach: ({ msw }) => {
    msw.use(
      http.post('/api/v1/practice-sessions/:id/logs', () =>
        HttpResponse.json(
          {
            detail:
              'a session holds either single runs of a trick or one summary of them, not both',
          },
          { status: 409 },
        ),
      ),
    )
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Add all to this session' }))
    await expect(
      await canvas.findByText(
        'a session holds either single runs of a trick or one summary of them, not both',
      ),
    ).toBeInTheDocument()
  },
}
