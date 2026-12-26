import { useReducedMotion } from '@mantine/hooks'
import { useCallback, useMemo, useState } from 'react'

/**
 * Whether an animation that loops on its own may play. Without the
 * reduced-motion preference it always does. With it, it stands still until the
 * user asks for it: the pointer resting on it (`hoverProps`, which also covers
 * a finger held on it), or `toggle` from a control.
 *
 * `reduced` tells a caller whether to offer such a control.
 */
export function useMotionGate() {
  // Read on the first render: a state seeded from it (a player that starts
  // paused) would otherwise see `false` and start playing.
  const reduced = useReducedMotion(false, { getInitialValueInEffect: false })
  const [engaged, setEngaged] = useState(false)
  const toggle = useCallback(() => setEngaged((e) => !e), [])
  const hoverProps = useMemo(
    () => ({
      onPointerEnter: () => setEngaged(true),
      onPointerLeave: () => setEngaged(false),
      onPointerCancel: () => setEngaged(false),
    }),
    [],
  )
  return { reduced, playing: !reduced || engaged, toggle, hoverProps }
}
