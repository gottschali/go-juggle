import { useCurrentUser } from './useCurrentUser'

/** Whether the signed-in user is a guest: an account with no email or password yet (ADR 0004). */
export function useIsGuest(): boolean {
  return useCurrentUser().data?.isGuest === true
}
