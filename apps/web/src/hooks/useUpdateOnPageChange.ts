import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import { updateOnPageChange } from '../lib/appUpdate'

/**
 * Switches to a newer deployed version, once a check has found one
 * (useUpdateReady), when the user moves to another page. A new query or
 * hash is the same page (a pattern typed into the info page), so only the
 * path counts.
 */
export function useUpdateOnPageChange(): void {
  const { pathname } = useLocation()
  const previous = useRef(pathname)
  useEffect(() => {
    if (pathname === previous.current) return
    previous.current = pathname
    void updateOnPageChange()
  }, [pathname])
}
