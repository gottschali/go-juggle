import { useEffect, useState } from 'react'

let pressed = false

/**
 * Whether a key has been pressed since the page was opened: someone at a
 * keyboard, for whom Tab, find in page and the shortcuts need what a phone
 * can fetch later.
 */
export function useKeyPressed(): boolean {
  const [seen, setSeen] = useState(pressed)
  useEffect(() => {
    if (seen) return
    const onKey = () => {
      pressed = true
      setSeen(true)
    }
    window.addEventListener('keydown', onKey, { once: true })
    return () => window.removeEventListener('keydown', onKey)
  }, [seen])
  return seen
}
