import type { PracticeLog } from '../api/types'

/**
 * The runs to ask about: of those a watch counted as new bests, the highest
 * per trick, metric and prop. Confirming it confirms the lower ones too.
 */
export function highestUnconfirmed(logs: PracticeLog[]): PracticeLog[] {
  const highest = new Map<string, PracticeLog>()
  for (const log of logs) {
    if (!log.bestUnconfirmed) continue
    const key = `${log.trickId} ${log.metric} ${log.prop}`
    const other = highest.get(key)
    if (!other || (log.maxValue ?? 0) > (other.maxValue ?? 0)) highest.set(key, log)
  }
  return [...highest.values()]
}
