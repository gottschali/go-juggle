// Periodic Background Sync (#226): asks the browser to wake the service
// worker about once a day to set the app icon's badge while the app is
// closed (public/badge-sw.js). Chromium only, and only for an installed
// app, whose permission it grants without a prompt; elsewhere every call
// here does nothing.

/** The tag public/badge-sw.js answers to. */
const TAG = 'app-badge'
/** The issue's once a day; the browser may wake it less often. */
const MIN_INTERVAL_MS = 24 * 60 * 60 * 1000

interface PeriodicSyncManager {
  register: (tag: string, options: { minInterval: number }) => Promise<void>
  unregister: (tag: string) => Promise<void>
}
type PeriodicSyncRegistration = ServiceWorkerRegistration & { periodicSync?: PeriodicSyncManager }

async function periodicSync(): Promise<PeriodicSyncManager | null> {
  if (!('serviceWorker' in navigator)) return null
  const registration = (await navigator.serviceWorker.getRegistration()) as
    | PeriodicSyncRegistration
    | undefined
  return registration?.periodicSync ?? null
}

/** Registers the daily wake for a signed-in user. Best effort. */
export async function startBadgeSync(): Promise<void> {
  const sync = await periodicSync()
  if (!sync) return
  const permission = await navigator.permissions.query({
    // Not in TypeScript's PermissionName list yet.
    name: 'periodic-background-sync' as PermissionName,
  })
  if (permission.state === 'granted') await sync.register(TAG, { minInterval: MIN_INTERVAL_MS })
}

/** Stops it again on sign-out. Best effort. */
export async function stopBadgeSync(): Promise<void> {
  await (await periodicSync())?.unregister(TAG)
}
