// Keeping an installed app up to date. The service worker (vite-plugin-pwa)
// precaches the whole app and serves it from that cache. When a new
// version is deployed, the browser fetches the new sw.js (on navigation,
// or when asked to) and installs it next to the old one, but the new one
// then waits: it only takes over once every window of the app is closed,
// or when told to skip waiting with a SKIP_WAITING message. An installed
// app that is only ever resumed from the background may never be closed,
// so here the page notices a waiting version and offers to switch to it.

const container = () =>
  typeof navigator !== 'undefined' && 'serviceWorker' in navigator ? navigator.serviceWorker : null

/** Resolves once worker has finished installing: whether it made it. */
function installed(worker: ServiceWorker): Promise<boolean> {
  if (worker.state !== 'installing') return Promise.resolve(worker.state !== 'redundant')
  return new Promise((resolve) => {
    const onChange = () => {
      if (worker.state === 'installing') return
      worker.removeEventListener('statechange', onChange)
      resolve(worker.state !== 'redundant')
    }
    worker.addEventListener('statechange', onChange)
  })
}

export type UpdateCheck =
  /** A newer version is downloaded and waiting; applyUpdate switches to it. */
  | 'available'
  /** sw.js is unchanged: this is the newest version. */
  | 'current'
  /** No service worker (dev server, or an unsupported browser): every load fetches the newest. */
  | 'no-service-worker'

/**
 * Asks the browser to fetch sw.js again now rather than whenever it next
 * would, and reports whether a newer version is ready (installing it
 * first, if that's still going on).
 */
export async function checkForUpdate(): Promise<UpdateCheck> {
  const registration = await container()?.getRegistration()
  if (!registration) return 'no-service-worker'
  await registration.update()
  if (registration.installing) await installed(registration.installing)
  return registration.waiting ? 'available' : 'current'
}

/** How long the waiting version gets to take over before the page reloads regardless. */
const TAKEOVER_TIMEOUT_MS = 5000

/**
 * Switches to the waiting version: tells it to take over, and reloads the
 * page into it once it has, or after TAKEOVER_TIMEOUT_MS if it never says
 * so, so a button showing the reload in progress cannot spin for ever.
 * Without a waiting version it just reloads.
 */
export async function applyUpdate(): Promise<void> {
  const sw = container()
  const registration = await sw?.getRegistration()
  if (!sw || !registration?.waiting) {
    window.location.reload()
    return
  }
  let reloading = false
  const reload = () => {
    if (reloading) return
    reloading = true
    window.location.reload()
  }
  sw.addEventListener('controllerchange', reload, { once: true })
  setTimeout(reload, TAKEOVER_TIMEOUT_MS)
  registration.waiting.postMessage({ type: 'SKIP_WAITING' })
}

/**
 * Calls onAvailable when a newer version is waiting: one already waiting
 * when the page loaded, or one that finishes installing later. The first
 * install of the app doesn't count, as there is nothing to update from.
 * Returns the unsubscribe function.
 */
export function watchForUpdates(onAvailable: () => void): () => void {
  const sw = container()
  if (!sw) return () => {}
  let registration: ServiceWorkerRegistration | undefined
  let stopped = false
  const onUpdateFound = () => {
    const worker = registration?.installing
    if (!worker) return
    void installed(worker).then((ok) => {
      if (ok && !stopped && sw.controller) onAvailable()
    })
  }
  void sw.getRegistration().then((reg) => {
    if (!reg || stopped) return
    registration = reg
    if (reg.waiting && sw.controller) onAvailable()
    reg.addEventListener('updatefound', onUpdateFound)
  })
  return () => {
    stopped = true
    registration?.removeEventListener('updatefound', onUpdateFound)
  }
}

/** sessionStorage key prefix: the paths updateForMissingPage has already tried. */
const missingPageKey = 'update-for-missing-page:'

/**
 * For a URL the running version has no page for. An installed app keeps
 * serving the version it has until the user switches, and that version does
 * not know the pages a newer one added, so a fresh link to a new page lands
 * on "not found". If a newer version is waiting, or there is one to fetch,
 * this switches to it (reloading the page) and resolves true; otherwise
 * false. Nothing is lost by the reload: the page found nothing to show.
 *
 * Tried once per path in a tab, so a URL the newest version does not know
 * either shows its "not found" rather than reloading for ever.
 */
export async function updateForMissingPage(path: string): Promise<boolean> {
  const key = `${missingPageKey}${path}`
  try {
    if (sessionStorage.getItem(key)) return false
    if ((await checkForUpdate()) !== 'available') return false
    sessionStorage.setItem(key, '1')
  } catch {
    // Offline, or storage blocked: the "not found" stands.
    return false
  }
  await applyUpdate()
  return true
}

/** How often an open app looks for a newer version on its own. */
export const UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000

/**
 * The on-demand cache the service worker keeps the Go WASM module in. The
 * artifact's name has no content hash, so the build's version is in the
 * cache name instead and a new deployment starts a new cache (see the
 * runtimeCaching entry in vite.config.ts).
 */
const wasmCachePrefix = 'wasm-'

/**
 * Deletes the WASM caches earlier versions of the app left behind. Each
 * holds ~7 MB, and nothing reads them once this build's cache is in use.
 */
export async function clearStaleWasmCaches(): Promise<void> {
  if (typeof caches === 'undefined') return
  const current = `${wasmCachePrefix}${__APP_VERSION__}`
  const names = await caches.keys()
  await Promise.all(
    names
      .filter((name) => name.startsWith(wasmCachePrefix) && name !== current)
      .map((name) => caches.delete(name)),
  )
}
