// Web push in this browser (#224): whether it can be turned on, and
// subscribing with the server's key. The service worker shows what
// arrives (public/push-sw.js); the server sends it (PushService).

import { deletePushSubscription, savePushSubscription } from '../api/push'
import { uuidv7 } from './uuid'

/**
 * Where this browser stands:
 * - `unsupported`: no service worker or Push API.
 * - `install-first`: an iPhone or iPad, where only an app added to the
 *   Home Screen can receive pushes.
 * - `blocked`: the user denied notifications for the site.
 * - `available`: can be turned on (or already is: see `currentSubscription`).
 */
export type PushSupport = 'unsupported' | 'install-first' | 'blocked' | 'available'

const isIOS = (): boolean =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  // iPadOS asks for the desktop site: a Mac with a touch screen.
  (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1)

const isStandalone = (): boolean =>
  window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true

export function pushSupport(): PushSupport {
  const apis = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
  if (isIOS() && !isStandalone()) return 'install-first'
  if (!apis) return 'unsupported'
  if (Notification.permission === 'denied') return 'blocked'
  return 'available'
}

/** This browser's push subscription, if it has one (none before the worker registers). */
export async function currentSubscription(): Promise<PushSubscription | null> {
  if (pushSupport() !== 'available') return null
  const registration = await navigator.serviceWorker.getRegistration()
  return (await registration?.pushManager.getSubscription()) ?? null
}

/** The service worker, once it runs; it does not in `vite dev`, so give up after a while. */
async function readyWorker(): Promise<ServiceWorkerRegistration> {
  const timeout = new Promise<never>((_, reject) =>
    setTimeout(
      () => reject(new Error("The app's service worker isn't running. Reload and try again.")),
      10_000,
    ),
  )
  return Promise.race([navigator.serviceWorker.ready, timeout])
}

/** The server's base64url key as the bytes `pushManager.subscribe` takes. */
function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4))
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}

/** Tells the server about a subscription, so it pushes to it (again). */
async function save(subscription: PushSubscription): Promise<void> {
  const { endpoint, keys } = subscription.toJSON()
  if (!endpoint || !keys?.p256dh || !keys.auth) throw new Error('The browser gave no push keys.')
  await savePushSubscription({
    id: uuidv7(),
    endpoint,
    keys: { p256dh: keys.p256dh, auth: keys.auth },
  })
}

/**
 * Asks for permission (call it from a click: browsers refuse a prompt
 * without one), subscribes with the server's key and tells the server.
 */
export async function subscribe(publicKey: string): Promise<PushSubscription> {
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') throw new Error('Notifications were not allowed.')
  const registration = await readyWorker()
  // A subscription made with another key (the server's changed) can't be
  // reused: subscribe refuses a second key while it exists.
  await (await registration.pushManager.getSubscription())?.unsubscribe()
  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: keyBytes(publicKey),
  })
  await save(subscription)
  return subscription
}

/** Stops pushes to this browser: on the server, then in the browser. */
export async function unsubscribe(subscription: PushSubscription): Promise<void> {
  await deletePushSubscription(subscription.endpoint)
  await subscription.unsubscribe()
}

/**
 * Sends this browser's subscription again on a visit: the server keeps
 * when each was last seen, and one the browser renewed on its own gets
 * its new keys there. Best effort.
 */
export async function renewSubscription(): Promise<void> {
  if (pushSupport() !== 'available' || Notification.permission !== 'granted') return
  const subscription = await currentSubscription()
  if (subscription) await save(subscription)
}

/**
 * Forgets this browser's subscription on sign-out, so a shared computer
 * stops getting the account's reminders. Best effort: signing out goes on
 * either way.
 */
export async function forgetSubscription(): Promise<void> {
  try {
    const subscription = await currentSubscription()
    if (subscription) await unsubscribe(subscription)
  } catch {
    // Signed out regardless; the push service drops the subscription in time.
  }
}

/** The browser's IANA time zone, which the server reminds by. */
export const browserTimeZone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone
