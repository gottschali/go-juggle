import { useEffect, type RefObject } from 'react'

/**
 * Takes the element full screen with the browser's own API while wanted,
 * and tells when the browser left it (Esc). Where the API is missing (an
 * iPhone's Safari) the caller's fixed overlay is all there is.
 */
export function useFullscreen(
  element: RefObject<HTMLElement | null>,
  wanted: boolean,
  onLeave: () => void,
) {
  useEffect(() => {
    const el = element.current
    if (!el) return
    if (wanted && !document.fullscreenElement && el.requestFullscreen) {
      el.requestFullscreen().catch(() => undefined)
    } else if (!wanted && document.fullscreenElement === el) {
      void document.exitFullscreen().catch(() => undefined)
    }
  }, [element, wanted])
  useEffect(() => {
    const onChange = () => {
      if (!document.fullscreenElement && wanted && element.current?.requestFullscreen) onLeave()
    }
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [element, wanted, onLeave])
  // Leaving the page leaves full screen.
  useEffect(
    () => () => {
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined)
    },
    [],
  )
}
