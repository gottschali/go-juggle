const REMINDER_AFTER_LOGS = 10
const REMINDER_AFTER_MS = 7 * 24 * 3_600_000

/**
 * Whether to remind a guest that their practice is not backed up: from their
 * 10th log or after a week as a guest, and again a week after they last looked.
 */
export function reminderDue(
  createdAt: string,
  totalLogs: number,
  dismissedAt: number | null,
  now = Date.now(),
): boolean {
  if (dismissedAt !== null && now - dismissedAt < REMINDER_AFTER_MS) return false
  return totalLogs >= REMINDER_AFTER_LOGS || now - Date.parse(createdAt) >= REMINDER_AFTER_MS
}
