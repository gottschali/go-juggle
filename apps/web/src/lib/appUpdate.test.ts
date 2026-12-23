import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { updateForMissingPage } from './appUpdate'

/**
 * A server deploying this page's version or a newer one, and a service
 * worker registration that has the newer one waiting after update().
 */
function stubServiceWorker(newer: boolean) {
  const postMessage = vi.fn()
  const registration = {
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
  const fetch = vi.fn(async () =>
    Response.json({ version: newer ? `${__APP_VERSION__}-next` : __APP_VERSION__ }),
  )
  vi.stubGlobal('fetch', fetch)
  return { registration, postMessage, fetch }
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

  it('leaves the page alone when it is already the deployed version, though a worker waits', async () => {
    const { registration, postMessage } = stubServiceWorker(false)
    registration.waiting = { postMessage }
    await expect(updateForMissingPage('/apps/new-tool')).resolves.toBe(false)
    expect(reload).not.toHaveBeenCalled()
  })

  it('tries a path once, so a page no version has cannot reload for ever', async () => {
    const { fetch } = stubServiceWorker(true)
    await expect(updateForMissingPage('/apps/nowhere')).resolves.toBe(true)
    await expect(updateForMissingPage('/apps/nowhere')).resolves.toBe(false)
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('leaves the page alone when the check fails (offline)', async () => {
    const { registration, fetch } = stubServiceWorker(true)
    registration.update.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    fetch.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await expect(updateForMissingPage('/apps/new-tool')).resolves.toBe(false)
  })

  it('does nothing without a service worker', async () => {
    vi.stubGlobal('navigator', {})
    await expect(updateForMissingPage('/apps/new-tool')).resolves.toBe(false)
  })
})

describe('updateOnPageChange', () => {
  let reload: ReturnType<typeof vi.fn>
  // Fresh each test: the module remembers the newer version a check found.
  let appUpdate: typeof import('./appUpdate')

  beforeEach(async () => {
    vi.resetModules()
    appUpdate = await import('./appUpdate')
    const store = new Map<string, string>()
    vi.stubGlobal('sessionStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
    })
    reload = vi.fn()
    vi.stubGlobal('window', { location: { reload } })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('stays on this version until a check finds a newer one', async () => {
    stubServiceWorker(true)
    await expect(appUpdate.updateOnPageChange()).resolves.toBe(false)
    expect(reload).not.toHaveBeenCalled()
  })

  it('loads the new page from the newer version a check found', async () => {
    stubServiceWorker(false)
    vi.stubGlobal('fetch', async () => Response.json({ version: 'next' }))
    await appUpdate.checkForUpdate()
    await expect(appUpdate.updateOnPageChange()).resolves.toBe(true)
    expect(reload).toHaveBeenCalled()
  })

  it('switches once per version, so a reload the cache answered cannot repeat', async () => {
    stubServiceWorker(false)
    vi.stubGlobal('fetch', async () => Response.json({ version: 'next' }))
    await appUpdate.checkForUpdate()
    await appUpdate.updateOnPageChange()
    await expect(appUpdate.updateOnPageChange()).resolves.toBe(false)
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('stays when the check found this version deployed', async () => {
    stubServiceWorker(false)
    await appUpdate.checkForUpdate()
    await expect(appUpdate.updateOnPageChange()).resolves.toBe(false)
  })
})

describe('reloadOnMissingChunk', () => {
  let reload: ReturnType<typeof vi.fn>
  let target: EventTarget
  const missingChunk = () => {
    const event = new Event('vite:preloadError', { cancelable: true })
    target.dispatchEvent(event)
    return event
  }

  beforeEach(async () => {
    vi.resetModules()
    const { reloadOnMissingChunk } = await import('./appUpdate')
    const store = new Map<string, string>()
    vi.stubGlobal('sessionStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
    })
    reload = vi.fn()
    target = Object.assign(new EventTarget(), { location: { reload } })
    vi.stubGlobal('window', target)
    reloadOnMissingChunk()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('reloads into the deployed version, instead of failing', () => {
    expect(missingChunk().defaultPrevented).toBe(true)
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('lets the error stand when the reloaded version misses it too', () => {
    missingChunk()
    expect(missingChunk().defaultPrevented).toBe(false)
    expect(reload).toHaveBeenCalledTimes(1)
  })
})
