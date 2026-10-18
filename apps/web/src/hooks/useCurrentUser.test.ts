import { QueryClient, QueryObserver } from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'
import { currentUserQuery } from './useCurrentUser'

/**
 * The shape that used to loop: one reader always mounted (App's header) and
 * one mounted only while the query is not loading (LoginButton), both on the
 * ['me'] query. query-core resets a dataless query to 'pending' whenever it
 * refetches, so the second reader unmounts and mounts again on every failure
 * -- and each mount asks for another fetch unless retryOnMount is off.
 *
 * Driven through QueryObserver rather than React: the loop lives in the
 * query's options, and this suite has no DOM.
 */
function countFetchesWhileGating(client: QueryClient, failing: () => Promise<never>) {
  let fetches = 0
  const options = client.defaultQueryOptions({
    ...currentUserQuery,
    queryFn: () => {
      fetches++
      return failing()
    },
  })

  let unsubscribeGated: (() => void) | null = null
  const unsubscribeAlways = new QueryObserver(client, options).subscribe((result) => {
    if (result.isLoading) {
      unsubscribeGated?.()
      unsubscribeGated = null
    } else if (!unsubscribeGated) {
      unsubscribeGated = new QueryObserver(client, options).subscribe(() => {})
    }
  })

  return {
    fetches: () => fetches,
    stop: () => {
      unsubscribeGated?.()
      unsubscribeAlways()
    },
  }
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 50))

describe('the current user query', () => {
  it('does not refetch itself in a circle when the session check fails', async () => {
    // retry off so this measures mounts asking for fetches, not the retries
    // within one fetch that main.tsx configures.
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const gate = countFetchesWhileGating(client, () => Promise.reject(new Error('404')))

    await settle()
    const afterFirstFailure = gate.fetches()
    await settle()
    gate.stop()

    // Without retryOnMount: false this climbs for as long as the test waits.
    expect(afterFirstFailure).toBe(1)
    expect(gate.fetches()).toBe(1)
  })
})
