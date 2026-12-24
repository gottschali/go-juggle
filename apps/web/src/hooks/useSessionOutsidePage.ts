import { useEffect } from 'react'
import type { PracticeSession } from '../api/types'
import { media } from '../breakpoints'
import { pausedColor, recordingColor, themeHex } from '../colors'
import { sessionHref } from '../lib/routes'
import { markFavicon } from '../lib/sessionFavicon'
import { closeSessionNotification, showSessionNotification } from '../lib/sessionNotification'
import { isPaused, sessionStatusLabel } from '../lib/practiceSession'

/**
 * Shows a running practice session outside the page: a dot on the tab's
 * icon, red while it runs and gray while it's paused (the header
 * indicator's colors), and on a touch device with notifications allowed,
 * a notification that stays while the session runs and opens it.
 *
 * `session` is the running session, or null; `known` is false while that
 * can't be told yet, so a notification left from before isn't taken away
 * and put back while the app loads.
 */
export function useSessionOutsidePage(session: PracticeSession | null, known: boolean): void {
  const paused = session ? isPaused(session) : null
  useEffect(() => {
    if (paused === null) return
    return markFavicon(themeHex(paused ? pausedColor : recordingColor))
  }, [paused])

  const id = session?.id
  const label = session ? sessionStatusLabel(session) : null
  useEffect(() => {
    // A desktop has the tab's icon, and a notification that stays would
    // sit over the screen there.
    if (!id || !label || !window.matchMedia(media.coarsePointer).matches) return
    showSessionNotification(label, sessionHref(id)).catch(() => {})
  }, [id, label])
  useEffect(() => {
    if (known && !id) closeSessionNotification().catch(() => {})
  }, [known, id])
}
