/** The 10th log is when the reminder first appears. */
export const REMINDER_AFTER_LOGS = 10
/** So is a week of having the guest account, and the reminder returns each week. */
const REMINDER_AFTER_MS = 7 * 24 * 3_600_000

/** Whether it is time to remind a guest: ten logs, or a week, since the last dismissal. */
export function reminderDue(
  createdAt: string,
  totalLogs: number,
  dismissedAt: number | null,
  now = Date.now(),
): boolean {
  if (dismissedAt !== null && now - dismissedAt < REMINDER_AFTER_MS) return false
  return totalLogs >= REMINDER_AFTER_LOGS || now - Date.parse(createdAt) >= REMINDER_AFTER_MS
}
