import { useState } from 'react'
import type { LogPrefill } from '../components/LogPracticeForm'

/**
 * The page side of the log form's `prefill`: what to hand the form, and the
 * function that asks it to take up a trick (a row's log button calls it).
 */
export function useLogRequest() {
  const [prefill, setPrefill] = useState<LogPrefill>()
  const requestLog = (trickId: string) =>
    setPrefill((r) => ({ trickId, request: (r?.request ?? 0) + 1 }))
  return [prefill, requestLog] as const
}
