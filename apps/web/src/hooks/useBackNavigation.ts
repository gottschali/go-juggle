import { useCallback } from 'react'
import { useNavigate } from 'react-router-dom'

/**
 * Navigation out of a resource's page. leave goes to overview, replacing
 * the current entry: for a page whose resource was just deleted, which
 * must not stay reachable through back/forward. The way back otherwise is
 * the page's title (MiniAppPage), or the browser's back button.
 */
export function useBackNavigation(overview: string) {
  const navigate = useNavigate()
  const leave = useCallback(() => navigate(overview, { replace: true }), [navigate, overview])
  return { leave }
}
