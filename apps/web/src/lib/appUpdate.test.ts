import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { updateForMissingPage } from './appUpdate'

/** A service worker registration with or without a newer version waiting after update(). */
function stubServiceWorker(newer: boolean) {
  const postMessage = vi.fn()
  const registration = {
    installing: null,
    waiting: null as { postMessage: typeof postMessage } | null,
    update: vi.fn(async () => {
      if (newer) registration.waiting = { postMessage }
    }),
  }
  const container = {
    getRegistration: vi.fn(async () => registration),
    addEventListener: vi.fn(),
  }
  vi.stubGlobal('navigator', { serviceWorker: container })
  return { registration, postMessage }
}

describe('updateForMissingPage', () => {
  let reload: ReturnType<typeof vi.fn>

  beforeEach(() => {
    vi.useFakeTimers()
    const store = new Map<string, string>()
    vi.stubGlobal('sessionStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
    })
    reload = vi.fn()
    vi.stubGlobal('window', { location: { reload } })
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('switches to a newer version, which may know the page', async () => {
    const { postMessage } = stubServiceWorker(true)
    await expect(updateForMissingPage('/apps/new-tool')).resolves.toBe(true)
    expect(postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' })
  })

  it('leaves the page alone on the newest version', async () => {
    const { postMessage } = stubServiceWorker(false)
    await expect(updateForMissingPage('/apps/new-tool')).resolves.toBe(false)
    expect(postMessage).not.toHaveBeenCalled()
    expect(reload).not.toHaveBeenCalled()
  })

  it('tries a path once, so a page no version has cannot reload for ever', async () => {
    const { registration } = stubServiceWorker(true)
    await expect(updateForMissingPage('/apps/nowhere')).resolves.toBe(true)
    await expect(updateForMissingPage('/apps/nowhere')).resolves.toBe(false)
    expect(registration.update).toHaveBeenCalledTimes(1)
  })

  it('leaves the page alone when the check fails (offline)', async () => {
    const { registration } = stubServiceWorker(true)
    registration.update.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await expect(updateForMissingPage('/apps/new-tool')).resolves.toBe(false)
  })

  it('does nothing without a service worker', async () => {
    vi.stubGlobal('navigator', {})
    await expect(updateForMissingPage('/apps/new-tool')).resolves.toBe(false)
  })
})
