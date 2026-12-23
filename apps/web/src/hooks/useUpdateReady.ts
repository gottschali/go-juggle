import { useEffect, useState } from 'react'
import { checkForUpdate, UPDATE_CHECK_INTERVAL_MS } from '../lib/appUpdate'

/**
 * Looks for a newer version while the app is open (once it opens, every
 * hour, and whenever it comes back to the foreground), and says once the
 * server has one. It doesn't reload the page the user is on, which could
 * throw away a half-typed log: `applyUpdate` waits for the user, or the
 * next page change (useUpdateOnPageChange). `dismiss` hides the notice for
 * this visit.
 */
export function useUpdateReady(): { ready: boolean; dismiss: () => void } {
  const [ready, setReady] = useState(false)
  const [dismissed, setDismissed] = useState(false)

  useEffect(() => {
    let active = true
    const check = () => {
      checkForUpdate().then(
        (result) => {
          if (active && result === 'available') setReady(true)
        },
        // Offline: ask again later.
        () => {},
      )
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') check()
    }
    check()
    const timer = setInterval(check, UPDATE_CHECK_INTERVAL_MS)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      active = false
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  return { ready: ready && !dismissed, dismiss: () => setDismissed(true) }
}
