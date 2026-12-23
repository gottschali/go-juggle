import { useEffect, useState } from 'react'
import type { SwapAnimation } from '../components/SiteswapDiagram'

/** How long a landing-site swap glides, in milliseconds. */
export const SWAP_ANIM_MS = 460

/**
 * Plays a SiteswapDiagram's swap animation: set one with `setAnim`, and pass
 * `anim` and `animT` on to the diagram. It ends by itself; `setAnim(null)`
 * stops it early.
 */
export function useSwapAnimation() {
  const [anim, setAnim] = useState<SwapAnimation | null>(null)
  const [animT, setAnimT] = useState(0)

  useEffect(() => {
    if (!anim) return
    let raf: number
    const start = performance.now()
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / SWAP_ANIM_MS)
      setAnimT(t)
      if (t < 1) {
        raf = requestAnimationFrame(tick)
      } else {
        setAnim(null)
        setAnimT(0)
      }
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [anim])

  return { anim, animT, setAnim }
}
