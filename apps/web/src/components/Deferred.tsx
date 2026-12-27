import { useDeferredValue, type ReactNode } from 'react'

/**
 * Renders its children right after the page around them, in a render of their
 * own: for what a page opens without showing, such as its footer's rows or a
 * closed drawer's links, so that the first paint need not wait for them.
 */
export function Deferred({ children }: { children: ReactNode }) {
  return useDeferredValue(true, false) ? children : null
}
