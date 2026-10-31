// The installed app's icon badge (Badging API). Only an installed PWA
// shows one, and not every browser has the API, so this is best effort.
// The service worker sets the same badge while the app is closed
// (public/push-sw.js on a push, public/badge-sw.js on a periodic sync).

type BadgingNavigator = Navigator & {
  setAppBadge?: (n?: number) => Promise<void>
  clearAppBadge?: () => Promise<void>
}

/** Puts n on the app's icon, or clears it at 0. */
export function setBadgeCount(n: number): void {
  const badge = navigator as BadgingNavigator
  const call = n > 0 ? badge.setAppBadge?.(n) : badge.clearAppBadge?.()
  call?.catch(() => {})
}

/**
 * The number for the badge (#104): the tricks due for review; else 1 on a
 * day that still wants practice (practice reminders on, nothing logged
 * yet); else 0, and 0 signed out. Each input is null while it is unknown,
 * and so is the answer when it depends on one: the badge then stays as
 * the service worker left it. public/badge-sw.js counts the same way.
 */
export function badgeCount(state: {
  signedIn: boolean | null
  due: number | null
  practiceDue: boolean | null
}): number | null {
  if (state.signedIn === null) return null
  if (!state.signedIn) return 0
  if (state.due === null) return null
  if (state.due > 0) return state.due
  if (state.practiceDue === null) return null
  return state.practiceDue ? 1 : 0
}
