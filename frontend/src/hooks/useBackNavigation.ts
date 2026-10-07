import { useCallback } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

/**
 * Navigation out of a resource's page. back returns to wherever the user
 * came from (a list, a project, ...), like the browser's back button, and
 * falls back to overview when the page was opened directly. leave goes to
 * overview, replacing the current entry: for a page whose resource was
 * just deleted, which must not stay reachable through back/forward.
 */
export function useBackNavigation(overview: string) {
  const navigate = useNavigate()
  const location = useLocation()
  // 'default' is the key of the first entry of this tab's history.
  const hasHistory = location.key !== 'default'
  const back = useCallback(() => {
    if (hasHistory) navigate(-1)
    else navigate(overview)
  }, [hasHistory, navigate, overview])
  const leave = useCallback(() => navigate(overview, { replace: true }), [navigate, overview])
  return { back, leave }
}
