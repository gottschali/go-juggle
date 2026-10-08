import { useEffect } from 'react'

/** How close to the left edge a swipe must start to open the drawer. */
const EDGE_PX = 24
/** How far a swipe must travel sideways to count. */
const DISTANCE_PX = 60

/**
 * Opens a drawer with a swipe right from the screen's left edge and closes
 * it with a swipe left anywhere, while enabled. A swipe that is more
 * vertical than horizontal is a scroll and does nothing. Going back stays
 * with the browser's and the system's own back gestures.
 */
export function useEdgeSwipe({
  enabled,
  opened,
  onOpen,
  onClose,
}: {
  enabled: boolean
  opened: boolean
  onOpen: () => void
  onClose: () => void
}) {
  useEffect(() => {
    if (!enabled) return
    let start: { x: number; y: number } | null = null
    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return
      const { clientX: x, clientY: y } = e.touches[0]
      start = opened || x <= EDGE_PX ? { x, y } : null
    }
    const onEnd = (e: TouchEvent) => {
      if (!start) return
      const { clientX, clientY } = e.changedTouches[0]
      const dx = clientX - start.x
      const dy = clientY - start.y
      start = null
      if (Math.abs(dx) < DISTANCE_PX || Math.abs(dx) < 2 * Math.abs(dy)) return
      if (!opened && dx > 0) onOpen()
      else if (opened && dx < 0) onClose()
    }
    window.addEventListener('touchstart', onStart, { passive: true })
    window.addEventListener('touchend', onEnd, { passive: true })
    return () => {
      window.removeEventListener('touchstart', onStart)
      window.removeEventListener('touchend', onEnd)
    }
  }, [enabled, opened, onOpen, onClose])
}
