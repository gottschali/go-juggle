import { useLocalStorage } from '@mantine/hooks'
import { useCallback } from 'react'

/** The ids in a stored value, or none for a missing or malformed one. */
export function parseIds(value: string | undefined): string[] {
  try {
    const ids: unknown = JSON.parse(value ?? '[]')
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

/** The ids stored under key now, or null when storage cannot be read. */
function readIds(key: string): string[] | null {
  try {
    return parseIds(localStorage.getItem(key) ?? undefined)
  } catch {
    return null
  }
}

/**
 * The dismissed ids once id is dismissed too, at most max, the newest
 * last. Added to what is stored now (another tab's dismissals included),
 * or to this page's own list when storage cannot be read, so that a
 * dismissal still holds for this visit.
 */
export function withDismissed(
  stored: string[] | null,
  current: string[],
  id: string,
  max: number,
): string[] {
  return [...(stored ?? current).filter((other) => other !== id), id].slice(-max)
}

/**
 * The ids of notices dismissed in this browser, kept in localStorage under
 * key, and dismissing one. Every hook on the same key sees a dismissal at
 * once, in this tab and the others, and two tabs never undo each other's
 * (withDismissed). Only the newest max are kept: the notices they are for
 * go away by themselves, so the oldest ids stop mattering.
 */
export function useDismissedIds(key: string, max = 50): [string[], (id: string) => void] {
  const [ids, setIds] = useLocalStorage<string[]>({
    key,
    defaultValue: [],
    getInitialValueInEffect: false,
    deserialize: parseIds,
  })
  const dismiss = useCallback(
    (id: string) => setIds((current) => withDismissed(readIds(key), current, id, max)),
    [key, max, setIds],
  )
  return [ids, dismiss]
}
