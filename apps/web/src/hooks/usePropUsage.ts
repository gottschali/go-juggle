import { useLocalStorage } from '@mantine/hooks'
import { useCallback } from 'react'
import { parsePropUsage, withPick, type PropKind, type PropUsage } from '../lib/props'

/** Where the prop pick counts are kept. */
export const propUsageKey = 'gojuggle.propUsage'

/**
 * How often each prop was picked in this browser, kept in localStorage, and
 * counting one more pick. A prop picker offers the most picked first.
 */
export function usePropUsage(): [PropUsage, (kind: PropKind) => void] {
  const [usage, setUsage] = useLocalStorage<PropUsage>({
    key: propUsageKey,
    defaultValue: {},
    // Read on the first render: the picker ranks its props once, as it mounts.
    getInitialValueInEffect: false,
    deserialize: (value) => {
      try {
        return parsePropUsage(JSON.parse(value ?? '{}'))
      } catch {
        return {}
      }
    },
  })
  const record = useCallback(
    (kind: PropKind) => setUsage((current) => withPick(current, kind)),
    [setUsage],
  )
  return [usage, record]
}
