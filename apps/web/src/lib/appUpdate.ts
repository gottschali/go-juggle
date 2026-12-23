// Keeping an open app up to date. Page loads go to the server first (the
// service worker's navigation route in vite.config.ts), so opening the app
// online always runs the deployed version, and the worker's caches only
// answer offline. A page that stays open keeps running the version it
// loaded, though, as does one the cache answered because the network did
// not: an installed app resumed from the background may never be reloaded.
// So the page compares its version with the deployed one (version.json,
// written by the build): it offers to reload, and switches by itself at the
// next page change (updateOnPageChange).

const container = () =>
  typeof navigator !== 'undefined' && 'serviceWorker' in navigator ? navigator.serviceWorker : null

/** The newer version a check found deployed, if one did. */
let newerVersion: string | undefined

/** The deployed build's version, asked of the server (never a cache). */
async function deployedVersion(): Promise<string> {
  const response = await fetch(`${import.meta.env.BASE_URL}version.json`, { cache: 'no-store' })
  if (!response.ok) throw new Error(`version.json: ${response.status}`)
  return ((await response.json()) as { version: string }).version
}

export type UpdateCheck =
  /** The server has a newer version than this page; applyUpdate switches to it. */
  | 'available'
  /** This page is the deployed version. */
  | 'current'
  /** No service worker (dev server, or an unsupported browser): every load fetches the newest. */
  | 'no-service-worker'

/**
 * Asks the server which version is deployed, and the browser to fetch
 * sw.js again now, so the worker caches a newer version for offline use
 * rather than whenever it next would.
 */
export async function checkForUpdate(): Promise<UpdateCheck> {
  const registration = await container()?.getRegistration()
  if (!registration) return 'no-service-worker'
  void registration.update().catch(() => {})
  const deployed = await deployedVersion()
  if (deployed === __APP_VERSION__) return 'current'
  newerVersion = deployed
  return 'available'
}

/** How long a waiting worker gets to take over before the page reloads regardless. */
const TAKEOVER_TIMEOUT_MS = 5000

/**
 * Reloads the page, which loads the deployed version. A newer service
 * worker waiting to take over (with that version cached for offline use) is
 * told to first, and the page reloads once it has, or after
 * TAKEOVER_TIMEOUT_MS if it never says so, so a button showing the reload
 * in progress cannot spin for ever.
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

/** sessionStorage key: the version updateOnPageChange last switched to. */
const pageChangeKey = 'update-on-page-change'

/**
 * For the user moving to another page of the app: if a check found a newer
 * version deployed, loads the new page from it (reloading, and resolving
 * true) rather than from this one. Nothing is lost then: the page left is
 * gone anyway, and the new one has nothing on it yet.
 *
 * Once per deployed version in a tab, so a reload the cache answered (a
 * slow network) cannot repeat at every page change.
 */
export async function updateOnPageChange(): Promise<boolean> {
  if (!newerVersion) return false
  try {
    if (sessionStorage.getItem(pageChangeKey) === newerVersion) return false
    sessionStorage.setItem(pageChangeKey, newerVersion)
  } catch {
    // Storage blocked: no switching, rather than risk switching for ever.
    return false
  }
  await applyUpdate()
  return true
}

/** sessionStorage key prefix: the paths updateForMissingPage has already tried. */
const missingPageKey = 'update-for-missing-page:'

/**
 * For a URL the running version has no page for. A page that stayed open,
 * or that the cache answered, does not know the pages a newer version
 * added, so a link to a new page lands on "not found". If a newer version
 * is deployed, this switches to it (reloading the page) and resolves true;
 * otherwise false. Nothing is lost by the reload: the page found nothing
 * to show.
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

/** sessionStorage key: the version that last reloaded for a missing chunk. */
const missingChunkKey = 'reload-for-missing-chunk'

/**
 * Reloads when a chunk of the app's code fails to load (Vite's
 * vite:preloadError): a page that stayed open across a deploy asking for a
 * lazily loaded page the server no longer has, once the service worker's
 * cache has moved on too. The reload loads the deployed version.
 *
 * Once per version in a tab: if the reloaded page is this version again
 * and still misses the chunk (offline, say), the error stands and the error
 * page shows.
 */
export function reloadOnMissingChunk(): void {
  window.addEventListener('vite:preloadError', (event) => {
    try {
      if (sessionStorage.getItem(missingChunkKey) === __APP_VERSION__) return
      sessionStorage.setItem(missingChunkKey, __APP_VERSION__)
    } catch {
      // Storage blocked: no reloading, rather than risk reloading for ever.
      return
    }
    event.preventDefault()
    window.location.reload()
  })
}

/** How often an open app looks for a newer version on its own. */
export const UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000

/**
 * Deletes the WASM caches of earlier builds, which named one per version
 * (wasm-<version>). Each holds ~7 MB; the module now lives in the worker's
 * app-files cache (vite.config.ts).
 */
export async function clearOldWasmCaches(): Promise<void> {
  if (typeof caches === 'undefined') return
  const names = await caches.keys()
  await Promise.all(
    names.filter((name) => name.startsWith('wasm-')).map((name) => caches.delete(name)),
  )
}
