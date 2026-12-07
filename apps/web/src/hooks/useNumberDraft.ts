import { useState } from 'react'

const isCount = (n: number) => Number.isInteger(n) && n >= 1

/**
 * A number field over a value kept elsewhere (the URL, src/lib/urlState.ts):
 * a valid number is committed as it is typed, and what isn't one yet (an
 * emptied field, a lone minus) stays in the field until it is, rather than
 * the field snapping back to the value. A new value from elsewhere (back, a
 * link) replaces the draft.
 */
export function useNumberDraft(
  value: number,
  commit: (n: number) => void,
  valid: (n: number) => boolean = isCount,
): [number | string, (typed: number | string) => void] {
  const [draft, setDraft] = useState<{ typed: number | string; over: number } | null>(null)
  const shown = draft && draft.over === value ? draft.typed : value
  const change = (typed: number | string) => {
    const n = typeof typed === 'number' ? typed : typed.trim() === '' ? NaN : Number(typed)
    if (valid(n)) {
      setDraft(null)
      commit(n)
    } else {
      setDraft({ typed, over: value })
    }
  }
  return [shown, change]
}
