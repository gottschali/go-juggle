// What a mutation may say about itself in `meta`, which the query client's
// mutation cache (main.tsx) reads for every mutation in the app.

import type { TourEventName } from './tour'

export type MutationMeta = {
  /** The guided tour step this mutation completes (lib/tour.ts). */
  tourEvent?: TourEventName
  /**
   * The title of the notification a failure shows, saying what did not
   * happen ("Could not start the session"). The message is the server's.
   */
  errorTitle?: string
  /**
   * The call site shows the failure itself (through `mutation.error`),
   * so no notification. A mutation with an `onError` of its own needs
   * no flag: that already counts as handling it.
   */
  showsError?: true
  /**
   * The mutation writes the user's own data, so signed out it first starts
   * a guest account to hold it (#446, `ensureSession` in lib/session.ts).
   * Practice writes need no flag: the outbox starts one itself.
   */
  startsGuest?: true
}

declare module '@tanstack/react-query' {
  interface Register {
    mutationMeta: MutationMeta
  }
}
