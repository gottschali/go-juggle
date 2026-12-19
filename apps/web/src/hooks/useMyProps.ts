import { useQuery } from '@tanstack/react-query'
import { profileQueries } from '../api/profile'
import { useCurrentUser } from './useCurrentUser'
import type { PropKind } from '../lib/props'

const none: PropKind[] = []

/**
 * The props the signed-in juggler said they juggle, in their order, from
 * their profile (doc/adr/0014); none when signed out or not said.
 */
export function useMyProps(): PropKind[] {
  const signedIn = Boolean(useCurrentUser().data)
  return useQuery({ ...profileQueries.settings(), enabled: signedIn }).data?.props ?? none
}
