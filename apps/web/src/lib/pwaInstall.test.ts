import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { observeInstallActivity, recordInstallActivity } from './pwaInstall'

const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE
const MONTH = 30 * 24 * HOUR

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance', 'Date'] })
  vi.setSystemTime(new Date('2026-12-20T12:00:00Z'))
  const values = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('the install offer', () => {
  it('adds up active time and starts the cooldown even if the notice is ignored', () => {
    expect(recordInstallActivity(25 * MINUTE, true)).toBe(false)
    expect(recordInstallActivity(35 * MINUTE - 1, true)).toBe(false)
    expect(recordInstallActivity(1, true)).toBe(true)
    expect(recordInstallActivity(1, true)).toBe(false)
    vi.setSystemTime(Date.now() + MONTH - 1)
    expect(recordInstallActivity(1, true)).toBe(false)
    vi.setSystemTime(Date.now() + 1)
    expect(recordInstallActivity(1, true)).toBe(true)
  })

  it('waits for the user to return when the threshold is reached while leaving', () => {
    expect(recordInstallActivity(HOUR, false)).toBe(false)
    expect(recordInstallActivity(1, true)).toBe(true)
  })

  it('stops counting on blur and caps idle time after each interaction', () => {
    const window = Object.assign(new EventTarget(), { setInterval, clearInterval })
    const document = Object.assign(new EventTarget(), { hidden: false, hasFocus: () => true })
    vi.stubGlobal('window', window)
    vi.stubGlobal('document', document)
    const samples = vi.fn<(elapsed: number, canOffer: boolean) => void>()
    const stop = observeInstallActivity(samples)
    const tap = () => {
      const event = new Event('pointerdown')
      Object.defineProperty(event, 'isTrusted', { value: true })
      window.dispatchEvent(event)
    }

    vi.advanceTimersByTime(HOUR)
    expect(samples).not.toHaveBeenCalled()
    tap()
    vi.advanceTimersByTime(20_000)
    window.dispatchEvent(new Event('blur'))
    expect(samples.mock.calls).toEqual([
      [15_000, true],
      [5_000, false],
    ])
    vi.advanceTimersByTime(HOUR)
    expect(samples).toHaveBeenCalledTimes(2)

    samples.mockClear()
    tap()
    vi.advanceTimersByTime(HOUR)
    expect(samples.mock.calls.reduce((total, [elapsed]) => total + elapsed, 0)).toBe(MINUTE)
    stop()
  })
})

async function prepareWindowsInstall(install?: () => Promise<unknown>) {
  const window = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false }) })
  vi.stubGlobal('window', window)
  vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', install })
  vi.resetModules()
  const pwa = await import('./pwaInstall')
  pwa.startPwaInstall()
  const prompt = vi.fn(async () => ({ outcome: 'accepted' }))
  const offer = () => {
    const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt })
    window.dispatchEvent(event)
    return event
  }
  return { pwa, offer, prompt }
}

describe('Windows installation', () => {
  it('waits for browser eligibility and prefers the Web Install API', async () => {
    const install = vi.fn(async () => ({}))
    const { pwa, offer, prompt } = await prepareWindowsInstall(install)

    expect(pwa.getInstallOption()).toBeNull()
    expect(offer().defaultPrevented).toBe(true)
    expect(pwa.getInstallOption()).toBe('windows')
    expect(await pwa.promptPwaInstall()).toBe(true)
    expect(install).toHaveBeenCalledOnce()
    expect(prompt).not.toHaveBeenCalled()
    expect(localStorage.getItem('pwa-install:installed')).toBe('true')
    offer()
    expect(pwa.getInstallOption()).toBeNull()
  })

  it('uses the deferred prompt in browsers without the Web Install API', async () => {
    const { pwa, offer, prompt } = await prepareWindowsInstall()
    offer()
    expect(await pwa.promptPwaInstall()).toBe(true)
    expect(prompt).toHaveBeenCalledOnce()
  })

  it.each([
    ['AbortError', true],
    ['DataError', false],
  ])('handles %s without recording installation', async (name, handled) => {
    const { pwa, offer, prompt } = await prepareWindowsInstall(() =>
      Promise.reject(new DOMException('', name)),
    )
    offer()
    expect(await pwa.promptPwaInstall()).toBe(handled)
    expect(localStorage.getItem('pwa-install:installed')).toBeNull()
    expect(prompt).not.toHaveBeenCalled()
  })
})
