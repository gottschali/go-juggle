import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import { buildSim } from '@gojuggle/animator-core'
import { PRESETS } from '@gojuggle/animator-presets'
import { mount, type AnimatorThreeHandle, type Layers } from '@gojuggle/animator-three'
import { parsePatternForAnimator } from './parsePattern'

export interface PatternAnimatorProps {
  /** Siteswap notation, parsed via @gojuggle/siteswap-core (the real Go engine). */
  pattern: string
  /** Key into @gojuggle/animator-presets' PRESETS table. */
  preset: string
  dwell: number
  tempo: number
  playing: boolean
  layers: Layers
  follow: boolean
  overlay: boolean
  /** Called with a message when `pattern`/`preset` fail to build a sim, or null once it recovers. */
  onError?: (message: string | null) => void
}

export interface PatternAnimatorRef {
  clearTraces: () => void
  stepBeats: (dir: 1 | -1) => void
}

/**
 * Thin widget wiring @gojuggle/siteswap-core (parsing) + animator-core
 * (buildSim) + animator-presets (choreography) into an animator-three scene.
 * Owns only the canvas; host apps supply their own settings UI (see
 * frontend's PatternAnimatorHarness for the dev-harness chrome, or the M5
 * AnimatorSlot integration for the production widget).
 */
export const PatternAnimator = forwardRef<PatternAnimatorRef, PatternAnimatorProps>(
  function PatternAnimator(
    { pattern, preset, dwell, tempo, playing, layers, follow, overlay, onError },
    ref,
  ) {
    const mountRef = useRef<HTMLDivElement>(null)
    const handleRef = useRef<AnimatorThreeHandle | null>(null)
    const tempoRef = useRef(tempo)
    tempoRef.current = tempo

    useEffect(() => {
      const el = mountRef.current
      if (!el) return
      const handle = mount(el, { tempo, walk: 0, playing, layers, follow, overlay })
      handleRef.current = handle
      return () => {
        handle.dispose()
        handleRef.current = null
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps -- one-time mount; updates flow through setOpts/setSim below
    }, [])

    useEffect(() => {
      handleRef.current?.setOpts({ tempo, walk: 0, playing, layers, follow, overlay })
    }, [tempo, playing, layers, follow, overlay])

    useEffect(() => {
      let cancelled = false
      parsePatternForAnimator(pattern)
        .then((vals) => {
          if (cancelled) return
          const p = PRESETS[preset]
          const sim = buildSim(vals, { dwellBeats: dwell, choreo: p.fn, choreoPeriod: p.period })
          handleRef.current?.setSim(sim)
          onError?.(null)
        })
        .catch((err: unknown) => {
          if (cancelled) return
          handleRef.current?.setSim(null)
          onError?.(err instanceof Error ? err.message : String(err))
        })
      return () => {
        cancelled = true
      }
    }, [pattern, preset, dwell, onError])

    useImperativeHandle(
      ref,
      () => ({
        clearTraces: () => handleRef.current?.clearTraces(),
        stepBeats: (dir: 1 | -1) => handleRef.current?.stepBeats(dir, tempoRef.current),
      }),
      [],
    )

    return <div ref={mountRef} style={{ position: 'absolute', inset: 0 }} />
  },
)
