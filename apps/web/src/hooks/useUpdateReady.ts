import { useEffect, useState } from 'react'
import { checkForUpdate, UPDATE_CHECK_INTERVAL_MS, watchForUpdates } from '../lib/appUpdate'

/**
 * Looks for a newer version while the app is open (every hour, and whenever
 * it comes back to the foreground), and says once one is downloaded. It
 * doesn't switch by itself: the reload that takes could throw away a
 * half-typed log, so `applyUpdate` waits for the user. `dismiss` hides the
 * notice for this visit.
 */
export function useUpdateReady(): { ready: boolean; dismiss: () => void } {
  const [ready, setReady] = useState(false)

  useEffect(() => watchForUpdates(() => setReady(true)), [])

  useEffect(() => {
    const check = () => {
      void checkForUpdate().catch(() => {})
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') check()
    }
    const timer = setInterval(check, UPDATE_CHECK_INTERVAL_MS)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  return { ready, dismiss: () => setReady(false) }
}
