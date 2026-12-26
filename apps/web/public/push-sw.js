// Web push (#224), loaded into the service worker vite-plugin-pwa
// generates (vite.config.ts, workbox.importScripts). The server sends one
// JSON object per push (PushMessage in internal/service/push_service.go):
// { title, body, url, tag, badge }.

self.addEventListener('push', (event) => {
  let message
  try {
    message = event.data.json()
  } catch {
    message = { title: 'Go Juggle', body: event.data ? event.data.text() : '' }
  }
  const shown = self.registration.showNotification(message.title, {
    body: message.body,
    // A notification with the same tag replaces the one still showing.
    tag: message.tag,
    icon: 'pwa-192x192.png',
    data: { url: message.url || './' },
  })
  // The count on the installed app's icon (Badging API, where there is one).
  const badged =
    typeof message.badge === 'number' && 'setAppBadge' in navigator
      ? navigator.setAppBadge(message.badge).catch(() => {})
      : undefined
  event.waitUntil(Promise.all([shown, badged]))
})

// A click opens the notification's page: in a window of the app already
// open if there is one, else a new one. A link to another site always
// opens anew. The click closes the notification, except the running
// practice session's (src/lib/sessionNotification.ts), which stays until
// the session ends.
self.addEventListener('notificationclick', (event) => {
  if (!event.notification.data?.keepOnClick) event.notification.close()
  const url = new URL(event.notification.data?.url || './', self.registration.scope)
  event.waitUntil(
    (async () => {
      if (url.origin === self.location.origin) {
        const windows = await self.clients.matchAll({ type: 'window' })
        const open = windows.find((w) => new URL(w.url).origin === url.origin)
        if (open) {
          await open.focus()
          return open.navigate(url.href)
        }
      }
      return self.clients.openWindow(url.href)
    })(),
  )
})
