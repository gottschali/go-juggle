import { isCancelled, type GoStream } from '@gojuggle/siteswap-core'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { GenerateParams } from '../api/siteswap'
import { streamGeneratedSiteswaps } from '../api/siteswap'
import type { GeneratedSiteswap, GenerateSummary } from '../api/types'

export type GeneratorStatus = 'idle' | 'running' | 'done' | 'stopped' | 'error'

export interface GeneratorRun {
  status: GeneratorStatus
  /** What has arrived so far; reordered to the requested sorting when done. */
  siteswaps: GeneratedSiteswap[]
  /** Why nothing was generated, when the search could tell in advance. */
  reason?: string
  /** The search hit the requested result limit, so more patterns may exist. */
  truncated: boolean
  error?: Error
}

const IDLE: GeneratorRun = { status: 'idle', siteswaps: [], truncated: false }

/**
 * The last search that finished in this tab, with the parameters it ran
 * with. The settings are in the URL, the results are not: back from a
 * pattern to the generator shows them again instead of an empty page. One
 * run, in memory, like a query cache of size one; a reload starts afresh.
 */
const lastRun: { key: string; run: GeneratorRun | null } = { key: '', run: null }

const keyOf = (params: GenerateParams) => JSON.stringify(params)

/** The results of the last finished search, if it ran with `params`. */
export function lastGeneratorRun(params: GenerateParams | null): GeneratorRun | null {
  return params && lastRun.run && lastRun.key === keyOf(params) ? lastRun.run : null
}

/**
 * Batches arrive every few hundred patterns, which for a fast search is far
 * more often than a list of that size can be re-rendered. Coalescing them into
 * one state update per frame-ish keeps a running search from starving the UI
 * it exists to keep responsive.
 */
const FLUSH_INTERVAL_MS = 100

/**
 * Puts the received patterns into the order the summary asks for. Anything the
 * order does not mention (it shouldn't happen, but a mismatch should not lose
 * results) keeps its arrival position at the end.
 */
function applyOrder(
  siteswaps: GeneratedSiteswap[],
  order: string[] | undefined,
): GeneratedSiteswap[] {
  if (!order) return siteswaps
  const byNotation = new Map(siteswaps.map((s) => [s.notation, s]))
  const sorted: GeneratedSiteswap[] = []
  for (const notation of order) {
    const found = byNotation.get(notation)
    if (found) {
      sorted.push(found)
      byNotation.delete(notation)
    }
  }
  return [...sorted, ...byNotation.values()]
}

/**
 * Runs the siteswap generator as a stream: patterns show up while the search is
 * still going, and a search that turns out to be too big can be stopped.
 *
 * Deliberately not TanStack Query like the rest of the app's fetches - those
 * cache one settled response per key, whereas this is a single long call whose
 * value is the partial results along the way.
 */
export function useGeneratorStream(resume: GenerateParams | null = null) {
  const [run, setRun] = useState<GeneratorRun>(() => lastGeneratorRun(resume) ?? IDLE)
  // The parameters of the run going (or last gone), to file its results under.
  const runningKey = useRef(resume ? keyOf(resume) : '')
  const stream = useRef<GoStream<GenerateSummary> | null>(null)
  const pending = useRef<GeneratedSiteswap[]>([])
  const flushTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Cancelling settles the previous call one microtask later, by which time a
  // replacement run may already be going; only the current token may report.
  const token = useRef(0)

  const flush = useCallback(() => {
    if (flushTimer.current !== null) {
      clearTimeout(flushTimer.current)
      flushTimer.current = null
    }
    if (pending.current.length === 0) return
    const batch = pending.current
    pending.current = []
    setRun((prev) => ({ ...prev, siteswaps: [...prev.siteswaps, ...batch] }))
  }, [])

  const stop = useCallback(() => {
    token.current++
    stream.current?.cancel()
    stream.current = null
  }, [])

  /** Stops a running search and keeps what it found so far. */
  const stopAndKeep = useCallback(() => {
    stop()
    flush()
    setRun((prev) => (prev.status === 'running' ? { ...prev, status: 'stopped' } : prev))
  }, [flush, stop])

  // A run outlives the panel only to waste CPU in the worker, so let it go.
  useEffect(() => stop, [stop])

  // Keep a finished run for the next time the generator opens with its settings.
  useEffect(() => {
    if (run.status === 'done' || run.status === 'stopped') {
      lastRun.key = runningKey.current
      lastRun.run = run
    }
  }, [run])

  const start = useCallback(
    (params: GenerateParams) => {
      stop()
      pending.current = []
      runningKey.current = keyOf(params)
      const mine = ++token.current
      setRun({ status: 'running', siteswaps: [], truncated: false })

      const handle = streamGeneratedSiteswaps(params, (batch) => {
        if (token.current !== mine) return
        pending.current.push(...batch)
        flushTimer.current ??= setTimeout(flush, FLUSH_INTERVAL_MS)
      })
      stream.current = handle

      handle.result
        .then((summary) => {
          if (token.current !== mine) return
          flush()
          setRun((prev) => ({
            ...prev,
            status: 'done',
            siteswaps: applyOrder(prev.siteswaps, summary.order),
            reason: summary.reason,
            truncated: Boolean(summary.truncated),
          }))
        })
        .catch((err: unknown) => {
          if (token.current !== mine) return
          flush()
          if (isCancelled(err)) {
            // Keep what was found: a stopped search is still a useful one.
            setRun((prev) => ({ ...prev, status: 'stopped' }))
            return
          }
          setRun((prev) => ({
            ...prev,
            status: 'error',
            error: err instanceof Error ? err : new Error(String(err)),
          }))
        })
        .finally(() => {
          if (stream.current === handle) stream.current = null
        })
    },
    [flush, stop],
  )

  return { ...run, start, stop: stopAndKeep }
}
