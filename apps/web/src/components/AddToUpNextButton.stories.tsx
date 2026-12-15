import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, waitFor, within } from 'storybook/test'
import { http, planEntries, planEntryBody, trick531, signedIn } from '../../.storybook/msw-handlers'
import { AddToUpNextButton } from './AddToUpNextButton'

const meta = {
  component: AddToUpNextButton,
  tags: ['ai-generated'],
  args: { trickId: trick531.id, trickName: '531' },
} satisfies Meta<typeof AddToUpNextButton>

export default meta
type Story = StoryObj<typeof meta>

const queueIs = (entries: typeof planEntries) =>
  http.get('/practice-sessions/{id}/plan', ({ response }) =>
    response(200).json(entries.map(planEntryBody)),
  )

/** On a trick's page, a trick not in the queue yet: queueing puts it at the end. */
export const NotQueued: Story = {
  beforeEach: ({ msw }) => {
    msw.use(signedIn, queueIs([]))
  },
  play: async ({ canvas, userEvent }) => {
    await expect(await canvas.findByRole('button', { name: 'Queue' })).toBeVisible()
    await userEvent.click(canvas.getByRole('button', { name: 'Queue' }))
  },
}

let movedEntry = ''

/**
 * A trick already in the queue, behind another: it reads Queued, and
 * clicking it moves the trick to the front rather than adding it twice.
 */
export const Queued: Story = {
  beforeEach: ({ msw }) => {
    msw.use(signedIn)
    movedEntry = ''
    msw.use(
      // The trick is second in the default queue.
      http.post('/practice-plan-entries/{id}/move', ({ params, response }) => {
        movedEntry = String(params.id)
        return response(200).json(planEntryBody(planEntries[1]))
      }),
    )
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Queued' }))
    await waitFor(() => expect(movedEntry).toBe(planEntries[1].id))
  },
}

/** The first trick in the queue is the next one practised, so there is nothing to move it to. */
export const FirstInQueue: Story = {
  beforeEach: ({ msw }) => {
    msw.use(signedIn)
    msw.use(queueIs([planEntries[1], planEntries[0]]))
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('button', { name: 'Queued' })).toHaveAttribute(
      'data-disabled',
      'true',
    )
  },
}

/** An icon only, in a row of suggestions. */
export const Compact: Story = { args: { compact: true } }

/**
 * The queue couldn't be reached: a notification says what did not happen
 * and why, as for every mutation that doesn't report its own failure.
 */
export const Failing: Story = {
  beforeEach: ({ msw }) => {
    msw.use(
      signedIn,
      queueIs([]),
      http.get('/practice-plans/up-next', ({ response }) =>
        response('default').json(
          { type: 'about:blank', detail: 'Server unavailable' },
          { status: 503 },
        ),
      ),
    )
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Queue' }))
    const body = within(canvasElement.ownerDocument.body)
    const toast = await body.findByRole('alert')
    await expect(toast).toHaveTextContent('Could not put 531 on Up next')
    await expect(toast).toHaveTextContent('Server unavailable')
  },
}
