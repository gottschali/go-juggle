import { throttle } from 'nuqs'
import { NuqsAdapter } from 'nuqs/adapters/react-router/v7'
import { createElement, type ReactNode } from 'react'

/**
 * Puts useUrlState (src/lib/urlState.ts) in reach of the pages: inside the
 * router, around the app shell. Updates replace the history entry and leave
 * defaults out of the URL (nuqs's own defaults), at most one every 120 ms,
 * the rate Safari still accepts. A module of its own so the entry chunk
 * doesn't carry the registry's codecs.
 */
export function UrlStateProvider({ children }: { children: ReactNode }) {
  return createElement(NuqsAdapter, {
    // Keep the router location synchronized with the address before navigating away.
    defaultOptions: { limitUrlUpdates: throttle(120), shallow: false },
    children,
  })
}
