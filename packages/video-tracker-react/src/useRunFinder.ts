import { useCallback, useEffect, useRef, useState } from 'react'
import { findRuns, type FindRunsOptions, type RunScan } from './findRuns'

export interface RunFinderState {
  status: 'idle' | 'scanning' | 'done' | 'error'
  /** How far the scan is, 0 to 1. */
  progress: number
  result?: RunScan
  error?: string
  /** Scans the video at an address. A scan in progress is cancelled first. */
  scan: (src: string, options: Pick<FindRunsOptions, 'pose' | 'file' | 'region'>) => void
  cancel: () => void
  reset: () => void
}

/** Finds the runs of juggling in a video (see findRuns), one scan at a time. */
export function useRunFinder(): RunFinderState {
  const [status, setStatus] = useState<RunFinderState['status']>('idle')
  const [progress, setProgress] = useState(0)
  const [result, setResult] = useState<RunScan>()
  const [error, setError] = useState<string>()
  const controller = useRef<AbortController | undefined>(undefined)

  const reset = useCallback(() => {
    controller.current?.abort()
    controller.current = undefined
    setStatus('idle')
    setProgress(0)
    setResult(undefined)
    setError(undefined)
  }, [])

  const cancel = useCallback(() => {
    controller.current?.abort()
    controller.current = undefined
    setStatus((s) => (s === 'scanning' ? 'idle' : s))
    setProgress(0)
  }, [])

  const scan = useCallback<RunFinderState['scan']>((src, options) => {
    controller.current?.abort()
    const own = new AbortController()
    controller.current = own
    setStatus('scanning')
    setProgress(0)
    setResult(undefined)
    setError(undefined)
    findRuns(src, {
      ...options,
      signal: own.signal,
      onProgress: (p) => {
        // By the percent: a render at every frame read took a third of the scan.
        if (controller.current === own) setProgress(Math.floor(p * 100) / 100)
      },
    }).then(
      (scanned) => {
        if (controller.current !== own) return
        setResult(scanned)
        setStatus('done')
      },
      (err: unknown) => {
        if (controller.current !== own) return
        setError(err instanceof Error ? err.message : String(err))
        setStatus('error')
      },
    )
  }, [])

  useEffect(() => () => controller.current?.abort(), [])

  return { status, progress, result, error, scan, cancel, reset }
}
