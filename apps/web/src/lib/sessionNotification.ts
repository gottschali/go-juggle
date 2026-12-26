// A notification that stays while a practice session runs, so a phone
// shows the session outside the app; a tap on it opens the session
// (public/push-sw.js handles the click, which leaves this one open).
// Shown only where notifications are already allowed (for push, from the
// profile): starting a session never asks for the permission.

/** One session notification at a time: a new one replaces it in place. */
export const SESSION_NOTIFICATION_TAG = 'practice-session'

async function registration(): Promise<ServiceWorkerRegistration | undefined> {
  if (!('serviceWorker' in navigator)) return undefined
  // Not `ready`: in `vite dev` no worker ever runs, and nothing should wait for one.
  return navigator.serviceWorker.getRegistration()
}

/** Whether a session notification can be shown here without asking for anything. */
export const canNotify = (): boolean =>
  'Notification' in window && Notification.permission === 'granted'

/** Shows (or updates, silently) the running session's notification. */
export async function showSessionNotification(title: string, url: string): Promise<void> {
  if (!canNotify()) return
  await (
    await registration()
  )?.showNotification(title, {
    tag: SESSION_NOTIFICATION_TAG,
    icon: `${import.meta.env.BASE_URL}pwa-192x192.png`,
    // The user started the session themselves: no sound or buzz, then or
    // when a pause updates it.
    silent: true,
    requireInteraction: true,
    data: { url, keepOnClick: true },
  })
}

/** Takes the session notification away, wherever it was shown from. */
export async function closeSessionNotification(): Promise<void> {
  const notifications = await (
    await registration()
  )?.getNotifications({ tag: SESSION_NOTIFICATION_TAG })
  for (const notification of notifications ?? []) notification.close()
}
