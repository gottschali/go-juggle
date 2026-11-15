import { useCallback, useEffect, useMemo, useState } from 'react'

/** A catch somebody marked by hand: when, and where in the picture if they pointed at it. */
export interface CatchLabel {
  /** Seconds into the clip. */
  t: number
  /** Where the ball was, as fractions of the picture's width and height. */
  x?: number
  y?: number
}

const storageKey = (clip: string) => `video-tracker-catches:${clip}`

/** The catches marked for a clip earlier in this browser, if it kept them. */
function stored(clip: string): CatchLabel[] {
  try {
    return JSON.parse(localStorage.getItem(storageKey(clip)) ?? '[]') as CatchLabel[]
  } catch {
    return []
  }
}

/**
 * The catches of a clip as somebody marks them by hand, to check the
 * tracker's own against. They are kept in this browser as they are made, so
 * a reload does not lose them.
 */
export function useCatchLabels(clip: string) {
  // In the order they were marked, so that taking one back takes the last
  // one made, wherever in the clip it is.
  const [marked, setMarked] = useState<CatchLabel[]>(() => stored(clip))
  useEffect(() => {
    try {
      localStorage.setItem(storageKey(clip), JSON.stringify(marked))
    } catch {
      // Without storage the marks live as long as the page.
    }
  }, [clip, marked])
  /** In the order they happen in the clip. */
  const labels = useMemo(() => [...marked].sort((a, b) => a.t - b.t), [marked])
  const add = useCallback((label: CatchLabel) => setMarked((all) => [...all, label]), [])
  /** Takes back the catch marked last. */
  const undo = useCallback(() => setMarked((all) => all.slice(0, -1)), [])
  /** Takes one mark out, whichever it is. */
  const remove = useCallback(
    (label: CatchLabel) => setMarked((all) => all.filter((other) => other !== label)),
    [],
  )
  const clear = useCallback(() => setMarked([]), [])
  return { labels, add, undo, remove, clear }
}
