import { useEffect, useState } from 'react'
import { throwKey, type SimInput } from '@gojuggle/animator-core'
import { parsePatternForAnimator } from '@gojuggle/animator-react'

/** One throw of a pattern as the beat styles list it. */
export interface BeatThrow {
  /** animator-core's throwKey: how settings name the throw. */
  key: string
  label: string
  /** Whether its hand throws others with it, so its multiplex layout matters. */
  multiplex: boolean
}

/** The throws of one full period of a pattern, in beat order. */
export function beatThrowsOf(input: SimInput): BeatThrow[] {
  return input.throws
    .toSorted((a, b) => a.beat - b.beat || a.hand - b.hand || a.index - b.index)
    .map((t) => ({
      key: throwKey(t, input.fullPeriod),
      label: `Beat ${t.beat + 1}, ${t.hand === 0 ? 'right' : 'left'} hand: the ${t.height}`,
      multiplex: input.throws.some((o) => o !== t && o.beat === t.beat && o.hand === t.hand),
    }))
}

/** The throws of `pattern`, none while it is read or when it is invalid. */
export function useBeatThrows(pattern: string): BeatThrow[] {
  const [throws, setThrows] = useState<BeatThrow[]>([])
  useEffect(() => {
    let cancelled = false
    parsePatternForAnimator(pattern)
      .then((input) => !cancelled && setThrows(beatThrowsOf(input)))
      .catch(() => !cancelled && setThrows([]))
    return () => {
      cancelled = true
    }
  }, [pattern])
  return throws
}
