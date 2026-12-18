import { useEffect, useState } from 'react'
import type { PatternFeature } from '../lib/patternFeatures'
import {
  completeSiteswap,
  type SiteswapCompletions,
  type SiteswapConstraints,
} from '../lib/siteswapCompletions'

const none: SiteswapCompletions = { patterns: [], complete: false }

/**
 * The completions of what was typed in a pattern field, kept until the next
 * ones arrive. They are worked out afresh for every prefix, so they are not
 * cached as queries are.
 */
export function useSiteswapCompletions(
  prefix: string,
  constraints: SiteswapConstraints,
  supports: readonly PatternFeature[],
  enabled: boolean,
): SiteswapCompletions {
  const [completions, setCompletions] = useState(none)
  const { accepts, ...numbers } = constraints
  // By value, so a field passing a new object each render asks once.
  const key = JSON.stringify([numbers, supports])

  useEffect(() => {
    if (!enabled) return
    let live = true
    const [byValue, features] = JSON.parse(key) as [SiteswapConstraints, PatternFeature[]]
    completeSiteswap(prefix, { ...byValue, accepts }, features).then(
      (next) => {
        if (!live) return
        setCompletions((old) =>
          old.complete === next.complete && old.patterns.join('\n') === next.patterns.join('\n')
            ? old
            : next,
        )
      },
      () => {},
    )
    return () => {
      live = false
    }
  }, [prefix, key, accepts, enabled])

  return enabled ? completions : none
}
