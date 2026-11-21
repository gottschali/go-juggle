import { useLocalStorage } from '@mantine/hooks'
import { useCallback } from 'react'

/** The ids stored under key, or none for a missing or malformed value. */
function parseIds(value: string | undefined): string[] {
  try {
    const ids: unknown = JSON.parse(value ?? '[]')
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

const readIds = (key: string): string[] => {
  try {
    return parseIds(localStorage.getItem(key) ?? undefined)
  } catch {
    return []
  }
}

/**
 * The ids of notices dismissed in this browser, kept in localStorage under
 * key, and dismissing one. Every hook on the same key sees a dismissal at
 * once, in this tab and the others, and a dismissal adds to what is stored
 * now rather than to this hook's copy, so two tabs never undo each other's.
 * Only the newest max are kept: the notices they are for go away by
 * themselves, so the oldest ids stop mattering.
 */
export function useDismissedIds(key: string, max: number): [string[], (id: string) => void] {
  const [ids, setIds] = useLocalStorage<string[]>({
    key,
    defaultValue: [],
    getInitialValueInEffect: false,
    deserialize: parseIds,
  })
  const dismiss = useCallback(
    (id: string) =>
      setIds(() => [...readIds(key).filter((stored) => stored !== id), id].slice(-max)),
    [key, max, setIds],
  )
  return [ids, dismiss]
}
