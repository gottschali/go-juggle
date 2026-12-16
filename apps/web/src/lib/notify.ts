// Toasts: short messages about something that just happened (a save that
// failed), from @mantine/notifications. They come and go on their own.
// What waits for the user instead (a new version, a practice reminder, an
// announcement) is a notice in the header's bell (NotificationsMenu).
//
// @mantine/notifications is loaded on demand, here and for its container
// (components/Toasts.tsx), so it stays out of the first load.

import { createElement } from 'react'
import { errorMessage } from '../api/auth'
import { dangerColor } from '../colors'
import { WarningIcon } from '../icons'
import type { MutationMeta } from './mutationMeta'
import i18next from 'i18next'

/** How long a failure stays up: long enough to read the server's reason. */
const FAILURE_MS = 8000

/** Says that something failed, and why: the server's reason, or the error's. */
export async function notifyFailure(
  err: unknown,
  title = i18next.t('shared.somethingWentWrong', 'Something went wrong'),
): Promise<void> {
  // A namespace, not `const { notifications } = await import(...)`: with
  // that destructuring, Rolldown splits some 40 modules the entry shares
  // with lazy chunks out of the entry chunk, 20 KiB more on the first load.
  const toasts = await import('@mantine/notifications')
  toasts.notifications.show({
    color: dangerColor,
    title,
    message: errorMessage(err),
    icon: createElement(WarningIcon, { size: 18 }),
    autoClose: FAILURE_MS,
  })
}

/**
 * The failure of whichever of these mutations ran last, or null when it
 * has not failed: for one `ErrorAlert` shared by several actions.
 */
export function latestError(...mutations: { error: unknown; submittedAt: number }[]): unknown {
  const last = mutations.reduce((a, b) => (b.submittedAt > a.submittedAt ? b : a))
  return last.error
}

/** The parts of a mutation the cache's error handler looks at. */
export interface ReportableMutation {
  options: { onError?: unknown }
  meta?: MutationMeta
}

/**
 * Whether a failed mutation should be reported with a notification: unless
 * it reports failures itself, with an `onError` of its own or by showing
 * `mutation.error` (`meta.showsError`). Before this every mutation without
 * an `onError` failed silently.
 */
export function shouldNotifyFailure(mutation: ReportableMutation): boolean {
  return !mutation.options.onError && !mutation.meta?.showsError
}

/**
 * The mutation cache's `onError` (main.tsx): every mutation that does not
 * report its own failures gets a notification, titled by its
 * `meta.errorTitle`.
 */
export function reportMutationError(err: unknown, mutation: ReportableMutation): void {
  if (shouldNotifyFailure(mutation)) void notifyFailure(err, mutation.meta?.errorTitle)
}
