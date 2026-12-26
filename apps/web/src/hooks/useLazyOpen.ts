import { useEffect, useState } from 'react'

/**
 * For an overlay (a modal, a tooltip) that mounts when it first opens, and
 * stays for its closing. A closed one shows nothing but still renders, twice,
 * so those that every page or every link holds cost each page's start. Render
 * it only when `mounted`, and pass it the `opened` returned: it mounts closed
 * and opens a frame later, as one that mounts open skips its transition.
 */
export function useLazyOpen(wanted: boolean) {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    if (!wanted) return
    const frame = requestAnimationFrame(() => setReady(true))
    return () => cancelAnimationFrame(frame)
  }, [wanted])
  return { mounted: wanted || ready, opened: wanted && ready }
}
