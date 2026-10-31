import { notifications } from '@mantine/notifications'
import { HTTPError } from 'ky'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { latestError, notifyFailure, reportMutationError, shouldNotifyFailure } from './notify'

vi.mock('@mantine/notifications', () => ({ notifications: { show: vi.fn() } }))
const show = vi.mocked(notifications.show)

afterEach(() => show.mockClear())

describe('shouldNotifyFailure', () => {
  it('notifies for a mutation that reports nothing itself', () => {
    expect(shouldNotifyFailure({ options: {} })).toBe(true)
    expect(shouldNotifyFailure({ options: {}, meta: { errorTitle: 'Could not save' } })).toBe(true)
  })

  it('leaves a mutation with its own onError alone', () => {
    expect(shouldNotifyFailure({ options: { onError: () => {} } })).toBe(false)
  })

  it('leaves a mutation that shows its error in place alone', () => {
    expect(shouldNotifyFailure({ options: {}, meta: { showsError: true } })).toBe(false)
  })
})

describe('reportMutationError', () => {
  it('titles the notification by meta.errorTitle, with the error as the message', async () => {
    reportMutationError(new Error('the server is down'), {
      options: {},
      meta: { errorTitle: 'Could not start the session' },
    })
    await vi.waitFor(() => expect(show).toHaveBeenCalledOnce())
    expect(show.mock.calls[0][0]).toMatchObject({
      title: 'Could not start the session',
      message: 'the server is down',
    })
  })

  it('shows nothing for a mutation that reports its own failure', async () => {
    reportMutationError(new Error('x'), { options: { onError: () => {} } })
    await Promise.resolve()
    expect(show).not.toHaveBeenCalled()
  })
})

describe('notifyFailure', () => {
  it("shows the API's reason (its problem detail), not the status line", async () => {
    const response = new Response(JSON.stringify({ detail: 'the plan has ended' }), {
      status: 409,
      statusText: 'Conflict',
      headers: { 'Content-Type': 'application/problem+json' },
    })
    const err = new HTTPError(
      response,
      new Request('http://localhost/api/v1/x'),
      {} as ConstructorParameters<typeof HTTPError>[2],
    )
    Object.assign(err, { data: { detail: 'the plan has ended' } })
    await notifyFailure(err)
    expect(show.mock.calls[0][0]).toMatchObject({
      title: 'Something went wrong',
      message: 'the plan has ended',
    })
  })
})

describe('latestError', () => {
  const failed = new Error('failed')
  it("is the error of the mutation that ran last, or null when that one didn't fail", () => {
    expect(latestError({ error: failed, submittedAt: 2 }, { error: null, submittedAt: 1 })).toBe(
      failed,
    )
    expect(
      latestError({ error: failed, submittedAt: 1 }, { error: null, submittedAt: 2 }),
    ).toBeNull()
    expect(latestError({ error: null, submittedAt: 0 }, { error: null, submittedAt: 0 })).toBeNull()
  })
})
