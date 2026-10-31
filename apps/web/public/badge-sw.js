// Periodic Background Sync (#226), loaded into the service worker beside
// push-sw.js (vite.config.ts, workbox.importScripts). Chromium wakes an
// installed app's worker now and then, at most as often as the page asked
// when it registered (src/lib/badgeSync.ts) and less often for a site
// that is rarely used. Each wake sets the app icon's badge (#104) as the
// open app does, so it follows the review queue while the app stays
// closed. Other browsers never fire the event; push stays the reliable way.

const BADGE_SYNC_TAG = 'app-badge'

// The API at its default path, as navigateFallbackDenylist assumes too: a
// VITE_API_BASE elsewhere is not known to the worker.
const api = (path) => fetch(new URL(`/api/v1/${path}`, self.location.origin))

const localDate = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

// badgeCount in src/lib/appBadge.ts, from the same endpoints: the tricks
// due for review; else 1 on a day that still wants practice, with
// practice reminders on; else 0, and 0 signed out. Null when a request
// fails, which leaves the badge alone.
async function badgeCount() {
  const due = await api('practice-reviews/due-count')
  if (due.status === 401) return 0
  if (!due.ok) return null
  const count = (await due.json()).due
  if (count > 0) return count
  const settings = await api('settings')
  if (!settings.ok) return null
  if (!(await settings.json()).practiceReminders) return 0
  const today = localDate(new Date())
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  const activity = await api(
    `stats/activity?from=${today}&to=${today}&tz=${encodeURIComponent(tz)}`,
  )
  if (!activity.ok) return null
  return (await activity.json()).streak.practicedToday ? 0 : 1
}

self.addEventListener('periodicsync', (event) => {
  if (event.tag !== BADGE_SYNC_TAG || !('setAppBadge' in navigator)) return
  event.waitUntil(
    badgeCount()
      .then((n) => {
        if (n === null) return undefined
        return n > 0 ? navigator.setAppBadge(n) : navigator.clearAppBadge()
      })
      .catch(() => {}),
  )
})
