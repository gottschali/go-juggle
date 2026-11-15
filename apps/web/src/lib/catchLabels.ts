import { useCallback, useEffect, useState } from 'react'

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
  const [labels, setLabels] = useState<CatchLabel[]>(() => stored(clip))
  useEffect(() => {
    try {
      localStorage.setItem(storageKey(clip), JSON.stringify(labels))
    } catch {
      // Without storage the marks live as long as the page.
    }
  }, [clip, labels])
  const add = useCallback(
    (label: CatchLabel) => setLabels((all) => [...all, label].sort((a, b) => a.t - b.t)),
    [],
  )
  /** Takes back the catch marked last, whenever in the clip it is. */
  const undo = useCallback(() => setLabels((all) => all.slice(0, -1)), [])
  const clear = useCallback(() => setLabels([]), [])
  return { labels, add, undo, clear }
}
