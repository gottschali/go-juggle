import type { AudioRun } from '@gojuggle/audio-tracker-react'
import { usePracticeSessions } from './usePracticeReads'
import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useState } from 'react'
import { deletePracticeLog, logPractice, practiceQueries } from '../api/practice'
import { uuidv7 } from '../lib/uuid'
import { invalidatePracticeData } from '../lib/invalidate'
import { offerLoggedTrickForPlan } from '../lib/addLoggedTrickToPlan'

/** What became of one completed run, practice-log-wise. */
export type RunLog =
  | { status: 'logging' }
  | { status: 'logged'; logId: string; trickLabel: string }
  | { status: 'skipped' }
  | { status: 'failed'; error: string }

/** Default noise floor: a "run" of a second or two is usually a flash, a drop or a door. */
const DEFAULT_MIN_SECONDS = 3

/**
 * The Audio Counter's practice mode (#118): the picked trick, the noise
 * floor, and what became of each completed run. Feed every run to onRun.
 * A run is logged as its duration: the counter times runs reliably and only
 * estimates their catches, and the trick's rate turns the one into the other
 * wherever catches are wanted (#203). Without a session (enabled false) it
 * does nothing.
 */
export function useAudioPracticeLog(enabled: boolean) {
  const queryClient = useQueryClient()
  const [trick, setTrick] = useState<{ id: string; label: string } | null>(null)
  const [minSeconds, setMinSeconds] = useState(DEFAULT_MIN_SECONDS)
  const [runs, setRuns] = useState<Map<AudioRun, RunLog>>(new Map())
  const sessionsQuery = usePracticeSessions({ enabled })
  const openSession = sessionsQuery.data?.find((s) => !s.endedAt)

  const setRun = useCallback(
    (run: AudioRun, log: RunLog) => setRuns((prev) => new Map(prev).set(run, log)),
    [],
  )

  const invalidate = useCallback(
    (trickId: string, sessionId?: string) => {
      invalidatePracticeData(queryClient, trickId)
      if (sessionId)
        queryClient.invalidateQueries({ queryKey: practiceQueries.sessionLogs(sessionId).queryKey })
    },
    [queryClient],
  )

  /** Logs a run as a duration observation of the picked trick, in the open session if any. */
  const log = useCallback(
    async (run: AudioRun) => {
      if (!trick) return
      setRun(run, { status: 'logging' })
      const seconds = Math.max(1, Math.round(run.durationSec))
      try {
        const created = await logPractice({
          id: uuidv7(),
          trickId: trick.id,
          sessionId: openSession?.id,
          metric: 'duration',
          attempts: 1,
          sumValue: seconds,
          maxValue: seconds,
          minValue: seconds,
          performedAt: run.endedAt.toISOString(),
        })
        setRun(run, { status: 'logged', logId: created.id, trickLabel: trick.label })
        invalidate(trick.id, openSession?.id)
        if (openSession) {
          void offerLoggedTrickForPlan(queryClient, openSession.id, trick.id, trick.label)
        }
      } catch (err) {
        // Most likely offline: the run stays on screen, marked as not
        // recorded, with a retry.
        setRun(run, { status: 'failed', error: err instanceof Error ? err.message : String(err) })
      }
    },
    [trick, openSession, setRun, invalidate, queryClient],
  )

  /** Called for every completed run: logs it unless it's below the noise floor. */
  const onRun = useCallback(
    (run: AudioRun) => {
      if (!enabled || !trick) return
      if (run.durationSec < minSeconds) setRun(run, { status: 'skipped' })
      else void log(run)
    },
    [enabled, trick, minSeconds, log, setRun],
  )

  /** Deletes a run's practice log, if it has one. */
  const unlog = useCallback(
    async (run: AudioRun) => {
      const entry = runs.get(run)
      if (entry?.status !== 'logged') return
      await deletePracticeLog(entry.logId)
      setRuns((prev) => {
        const next = new Map(prev)
        next.delete(run)
        return next
      })
      if (trick) invalidate(trick.id, openSession?.id)
    },
    [runs, trick, openSession, invalidate],
  )

  /**
   * Two runs were merged into one: their logs go, and the merged run is
   * logged in their place if either of them was (or was held back as too
   * short, which the whole may no longer be).
   */
  const replace = useCallback(
    async (parts: AudioRun[], merged: AudioRun) => {
      if (!parts.some((part) => runs.has(part))) return
      try {
        // One after the other: each reads the logs the one before left.
        for (const part of parts) await unlog(part)
      } catch (err) {
        // A part's log could not be deleted (offline, most likely). Logging
        // the whole on top would count that time twice.
        setRun(merged, {
          status: 'failed',
          error: err instanceof Error ? err.message : String(err),
        })
        return
      }
      if (merged.durationSec < minSeconds) setRun(merged, { status: 'skipped' })
      else await log(merged)
    },
    [runs, unlog, log, minSeconds, setRun],
  )

  const loggedSeconds = [...runs.entries()].reduce(
    (sum, [run, entry]) => (entry.status === 'logged' ? sum + run.durationSec : sum),
    0,
  )

  return {
    trick,
    setTrick,
    minSeconds,
    setMinSeconds,
    runs,
    log,
    unlog,
    replace,
    onRun,
    openSession,
    loggedSeconds,
  }
}
