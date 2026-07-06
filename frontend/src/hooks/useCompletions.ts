import { useCallback, useEffect, useState } from 'react'
import type { CompletionStore } from '../lib/completionStore'

export interface Completions {
  completed: Set<string>
  isCompleted: (id: string) => boolean
  toggle: (id: string) => void
  loading: boolean
}

/**
 * Completion marks backed by a CompletionStore. Instantiate once per page and
 * pass the result down, so every consumer (map, table, stats) shares the same
 * state and toggling in one place updates all of them.
 */
export function useCompletions(store: CompletionStore): Completions {
  const [completed, setCompleted] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    store
      .load()
      .then((ids) => {
        if (!cancelled) setCompleted(ids)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [store])

  const toggle = useCallback(
    (id: string) => {
      setCompleted((previous) => {
        const next = new Set(previous)
        const done = !next.has(id)
        if (done) {
          next.add(id)
        } else {
          next.delete(id)
        }
        // optimistic update; persistence failures only cost the mark
        void store.setCompleted(id, done)
        return next
      })
    },
    [store],
  )

  const isCompleted = useCallback((id: string) => completed.has(id), [completed])

  return { completed, isCompleted, toggle, loading }
}
