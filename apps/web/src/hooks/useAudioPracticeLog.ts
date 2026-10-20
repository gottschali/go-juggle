import type { Sequence } from '@gojuggle/audio-tracker-react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useState } from 'react'
import { deletePracticeLog, fetchPracticeSessions, logPractice } from '../api/practice'
import { uuidv7 } from '../lib/uuid'

/** What became of one completed run, practice-log-wise. */
export type RunLog =
  | { status: 'logging' }
  | { status: 'logged'; logId: string; trickLabel: string }
  | { status: 'skipped' }
  | { status: 'failed'; error: string }

/** Default noise floor: a "run" of one or two catches is usually a drop or a door. */
const DEFAULT_MIN_CATCHES = 3

/**
 * The Audio Counter's practice mode (#118): the picked trick, the noise
 * floor, and what became of each completed run. Feed every run to onRun.
 * Without a session (enabled false) it does nothing.
 */
export function useAudioPracticeLog(enabled: boolean) {
  const queryClient = useQueryClient()
  const [trick, setTrick] = useState<{ id: string; label: string } | null>(null)
  const [minCatches, setMinCatches] = useState(DEFAULT_MIN_CATCHES)
  const [runs, setRuns] = useState<Map<Sequence, RunLog>>(new Map())
  const sessionsQuery = useQuery({
    queryKey: ['practice-sessions'],
    queryFn: fetchPracticeSessions,
    enabled,
  })
  const openSession = sessionsQuery.data?.find((s) => !s.endedAt)

  const setRun = useCallback(
    (seq: Sequence, log: RunLog) => setRuns((prev) => new Map(prev).set(seq, log)),
    [],
  )

  const invalidate = useCallback(
    (trickId: string, sessionId?: string) => {
      for (const key of [
        ['trick-stats', trickId],
        ['trick-logs', trickId],
        ['goals'],
        ['projects'],
        ['project'],
        ['activity'],
        ['stats-summary'],
        ['least-recent'],
        ['tricks-least-recent'],
      ]) {
        queryClient.invalidateQueries({ queryKey: key })
      }
      if (sessionId) queryClient.invalidateQueries({ queryKey: ['session-logs', sessionId] })
    },
    [queryClient],
  )

  /** Logs a run as a catches observation of the picked trick, in the open session if any. */
  const log = useCallback(
    async (seq: Sequence) => {
      if (!trick) return
      setRun(seq, { status: 'logging' })
      try {
        const created = await logPractice({
          id: uuidv7(),
          trickId: trick.id,
          sessionId: openSession?.id,
          metric: 'catches',
          attempts: 1,
          sumValue: seq.length,
          maxValue: seq.length,
          minValue: seq.length,
          performedAt: seq.endTime.toISOString(),
        })
        setRun(seq, { status: 'logged', logId: created.id, trickLabel: trick.label })
        invalidate(trick.id, openSession?.id)
      } catch (err) {
        // Most likely offline: the count stays on screen, marked as not
        // recorded, with a retry.
        setRun(seq, { status: 'failed', error: err instanceof Error ? err.message : String(err) })
      }
    },
    [trick, openSession, setRun, invalidate],
  )

  /** Called for every completed run: logs it unless it's below the noise floor. */
  const onRun = useCallback(
    (seq: Sequence) => {
      if (!enabled || !trick) return
      if (seq.length < minCatches) setRun(seq, { status: 'skipped' })
      else void log(seq)
    },
    [enabled, trick, minCatches, log, setRun],
  )

  /** Deletes a run's practice log, if it has one. */
  const unlog = useCallback(
    async (seq: Sequence) => {
      const entry = runs.get(seq)
      if (entry?.status !== 'logged') return
      await deletePracticeLog(entry.logId)
      setRuns((prev) => {
        const next = new Map(prev)
        next.delete(seq)
        return next
      })
      if (trick) invalidate(trick.id, openSession?.id)
    },
    [runs, trick, openSession, invalidate],
  )

  const loggedCatches = [...runs.entries()].reduce(
    (sum, [seq, entry]) => (entry.status === 'logged' ? sum + seq.length : sum),
    0,
  )

  return {
    trick,
    setTrick,
    minCatches,
    setMinCatches,
    runs,
    log,
    unlog,
    onRun,
    openSession,
    loggedCatches,
  }
}
