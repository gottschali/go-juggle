import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'

// public/badge-sw.js runs in the service worker, which no test here can
// install, so it is run against stand-ins for the worker's globals: its
// event listener, fetch (answered by path) and the Badging API.
const source = readFileSync(new URL('../../public/badge-sw.js', import.meta.url), 'utf8')

type Answers = Record<string, unknown>

function worker(answers: Answers) {
  const listeners: Record<string, (event: unknown) => void> = {}
  const self = {
    location: { origin: 'https://gojuggle.test' },
    addEventListener: (type: string, listener: (event: unknown) => void) => {
      listeners[type] = listener
    },
  }
  const navigator = { setAppBadge: vi.fn(async () => {}), clearAppBadge: vi.fn(async () => {}) }
  const fetch = vi.fn(async (url: URL) => {
    const answer = answers[url.pathname.replace('/api/v1/', '')]
    if (answer === undefined) throw new Error(`unexpected fetch of ${url.href}`)
    return typeof answer === 'number'
      ? new Response(null, { status: answer })
      : Response.json(answer)
  })
  new Function('self', 'navigator', 'fetch', source)(self, navigator, fetch)

  const sync = async (tag = 'app-badge') => {
    let done: Promise<unknown> = Promise.resolve()
    listeners.periodicsync({ tag, waitUntil: (p: Promise<unknown>) => (done = p) })
    await done
  }
  return { sync, navigator, fetch }
}

describe('the periodic badge sync', () => {
  it('puts the number of tricks due on the badge', async () => {
    const w = worker({ 'practice-reviews/due-count': { due: 4 } })
    await w.sync()
    expect(w.navigator.setAppBadge).toHaveBeenCalledWith(4)
  })

  it('shows 1 on a day that still wants practice, with nothing due', async () => {
    const w = worker({
      'practice-reviews/due-count': { due: 0 },
      settings: { practiceReminders: true },
      'stats/activity': { streak: { practicedToday: false } },
    })
    await w.sync()
    expect(w.navigator.setAppBadge).toHaveBeenCalledWith(1)
    const activity = new URL(w.fetch.mock.calls[2][0])
    expect(activity.searchParams.get('tz')).toBeTruthy()
  })

  it('clears it with nothing due and practice reminders off, or signed out', async () => {
    const off = worker({
      'practice-reviews/due-count': { due: 0 },
      settings: { practiceReminders: false },
    })
    await off.sync()
    expect(off.navigator.clearAppBadge).toHaveBeenCalled()
    const signedOut = worker({ 'practice-reviews/due-count': 401 })
    await signedOut.sync()
    expect(signedOut.navigator.clearAppBadge).toHaveBeenCalled()
  })

  it('leaves it alone when the server fails, and ignores other tags', async () => {
    const failing = worker({ 'practice-reviews/due-count': 503 })
    await failing.sync()
    await failing.sync('something-else')
    expect(failing.navigator.setAppBadge).not.toHaveBeenCalled()
    expect(failing.navigator.clearAppBadge).not.toHaveBeenCalled()
    expect(failing.fetch).toHaveBeenCalledOnce()
  })
})
