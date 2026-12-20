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
