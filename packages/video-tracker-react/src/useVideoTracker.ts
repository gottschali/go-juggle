import { useCallback, useEffect, useRef, useState } from 'react'
import { analyzeVideo, type AnalyzeVideoOptions, type VideoAnalysis } from './analyzeVideo'

export interface VideoTrackerState {
  status: 'idle' | 'analysing' | 'done' | 'error'
  /** 0 to 1 while analysing. */
  progress: number
  result?: VideoAnalysis
  error?: string
  /** Analyses the video loaded in the element. A run in progress is cancelled first. */
  run: (
    video: HTMLVideoElement,
    options?: Pick<
      AnalyzeVideoOptions,
      'width' | 'pose' | 'decoder' | 'file' | 'frameStep' | 'region' | 'range' | 'ballColor'
    >,
  ) => void
  /** Cancels a run and forgets the result, for when another video is chosen. */
  reset: () => void
}

/** Runs analyzeVideo and holds its progress and result. */
export function useVideoTracker(): VideoTrackerState {
  const [state, setState] = useState<Omit<VideoTrackerState, 'run' | 'reset'>>({
    status: 'idle',
    progress: 0,
  })
  const controller = useRef<AbortController | undefined>(undefined)

  const reset = useCallback(() => {
    controller.current?.abort()
    controller.current = undefined
    setState({ status: 'idle', progress: 0 })
  }, [])

  const run = useCallback<VideoTrackerState['run']>((video, options) => {
    controller.current?.abort()
    const own = new AbortController()
    controller.current = own
    setState({ status: 'analysing', progress: 0 })
    analyzeVideo(video, {
      ...options,
      signal: own.signal,
      onProgress: (progress) => {
        if (controller.current === own) setState({ status: 'analysing', progress })
      },
    }).then(
      (result) => {
        if (controller.current === own) setState({ status: 'done', progress: 1, result })
      },
      (error: unknown) => {
        if (controller.current !== own) return
        const message = error instanceof Error ? error.message : String(error)
        setState({ status: 'error', progress: 0, error: message })
      },
    )
  }, [])

  useEffect(() => () => controller.current?.abort(), [])

  return { ...state, run, reset }
}
