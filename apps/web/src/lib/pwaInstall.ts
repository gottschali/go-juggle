import { isIOS, isStandalone } from './appDisplay'

interface InstallPromptEvent extends Event {
  prompt: () => Promise<{ outcome: 'accepted' | 'dismissed' }>
}

type InstallPlatform = 'android' | 'ios' | 'windows'
type InstallNavigator = Navigator & { install?: () => Promise<unknown> }

const INSTALLED_KEY = 'pwa-install:installed'
const ACTIVITY_KEY = 'pwa-install:active-ms'
const OFFERED_KEY = 'pwa-install:offered-at'
const ACTIVE_TIME_MS = 60 * 60 * 1000
const COOLDOWN_MS = 30 * 24 * 60 * 60 * 1000
const IDLE_AFTER_MS = 60 * 1000
const SAMPLE_EVERY_MS = 15 * 1000

let platform: InstallPlatform | undefined
let installed = false
let installPrompt: InstallPromptEvent | undefined
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((listener) => listener())

export function subscribeToInstallOption(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function getInstallOption(): InstallPlatform | null {
  if (!platform || installed) return null
  // The browser's offer is also the installability signal on Windows,
  // where navigator.install() alone doesn't tell us if the app is installed.
  return platform === 'ios' || installPrompt ? platform : null
}

export function markPwaInstalled() {
  installed = true
  installPrompt = undefined
  try {
    localStorage.setItem(INSTALLED_KEY, 'true')
  } catch {
    // The current page still stops offering installation.
  }
  notify()
}

/** Listen before React mounts: the browser can offer installation during startup. */
export function startPwaInstall() {
  const { userAgent } = navigator
  if (isIOS()) platform = 'ios'
  else if (/Android/i.test(userAgent)) platform = 'android'
  else if (userAgent.includes('Windows')) platform = 'windows'
  if (!platform) return
  try {
    installed = localStorage.getItem(INSTALLED_KEY) === 'true'
  } catch {
    // Standalone detection still works when storage is unavailable.
  }
  if (isStandalone()) markPwaInstalled()
  if (installed) return

  window.addEventListener('storage', (event) => {
    if (event.key === INSTALLED_KEY && event.newValue === 'true') {
      installed = true
      installPrompt = undefined
      notify()
    }
  })
  window.addEventListener('appinstalled', markPwaInstalled)
  if (platform !== 'ios') {
    window.addEventListener('beforeinstallprompt', (event) => {
      if (installed) return
      event.preventDefault()
      installPrompt = event as InstallPromptEvent
      notify()
    })
  }
}

/** Ask during the button click. A browser prompt can only be used once. */
export async function promptPwaInstall(): Promise<boolean> {
  const prompt = installPrompt
  if (!prompt) return false
  installPrompt = undefined
  notify()
  try {
    const browser: InstallNavigator = navigator
    if (platform === 'windows' && typeof browser.install === 'function') {
      await browser.install()
      markPwaInstalled()
    } else if ((await prompt.prompt()).outcome === 'accepted') {
      markPwaInstalled()
    }
    return true
  } catch (error) {
    // The Web Install API uses AbortError for cancellation. Leave the
    // user on the current page, just as when they dismiss the older prompt.
    return platform === 'windows' && error instanceof DOMException && error.name === 'AbortError'
  }
}

/** Count use across visits, and start the cooldown even if the notice goes unread. */
export function recordInstallActivity(elapsedMs: number, canOffer: boolean): boolean {
  try {
    const previous = Number(localStorage.getItem(ACTIVITY_KEY)) || 0
    const activeMs = Math.min(previous + elapsedMs, ACTIVE_TIME_MS)
    if (previous < activeMs) localStorage.setItem(ACTIVITY_KEY, String(activeMs))
    if (!canOffer || activeMs < ACTIVE_TIME_MS) return false

    const now = Date.now()
    const lastOffer = Number(localStorage.getItem(OFFERED_KEY))
    if (lastOffer && now < lastOffer + COOLDOWN_MS) return false
    localStorage.setItem(OFFERED_KEY, String(now))
    return true
  } catch {
    // If we can't keep the cooldown, leave installation to the browser menu.
    return false
  }
}

/** Count time only while the eligible page is in use, with a minute's grace for reading or watching. */
export function observeInstallActivity(onSample: (elapsedMs: number, canOffer: boolean) => void) {
  let sampledAt = performance.now()
  let activeUntil = sampledAt

  const sample = (canOffer: boolean) => {
    const now = performance.now()
    const elapsed = Math.min(now, activeUntil) - sampledAt
    sampledAt = now
    if (elapsed > 0) onSample(elapsed, canOffer)
  }
  const pause = () => {
    sample(false)
    activeUntil = sampledAt
  }
  const interact = (event: Event) => {
    if (!event.isTrusted || document.hidden || !document.hasFocus()) return
    const now = performance.now()
    if (now >= activeUntil) sample(true)
    activeUntil = now + IDLE_AFTER_MS
  }
  const timer = window.setInterval(
    () => sample(!document.hidden && document.hasFocus()),
    SAMPLE_EVERY_MS,
  )
  const inputEvents = ['pointerdown', 'keydown', 'wheel'] as const
  for (const type of inputEvents)
    window.addEventListener(type, interact, { capture: true, passive: true })
  window.addEventListener('blur', pause)
  window.addEventListener('pagehide', pause)
  document.addEventListener('visibilitychange', pause)

  return () => {
    pause()
    window.clearInterval(timer)
    for (const type of inputEvents) window.removeEventListener(type, interact, true)
    window.removeEventListener('blur', pause)
    window.removeEventListener('pagehide', pause)
    document.removeEventListener('visibilitychange', pause)
  }
}
