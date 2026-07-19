import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import { buildSim, type Violation } from '@gojuggle/animator-core'
import { PRESETS } from '@gojuggle/animator-presets'
import { mount, type AnimatorThreeHandle, type Layers } from '@gojuggle/animator-three'
import { parsePatternForAnimator } from './parsePattern'
import { dwellPctToBeats } from './dwell'

export interface PatternAnimatorProps {
  /** Siteswap notation, parsed via @gojuggle/siteswap-core (the real Go engine). */
  pattern: string
  /** Key into @gojuggle/animator-presets' PRESETS table. */
  preset: string
  /** Dwell as a 0-100% fraction of the available catch-to-throw window. */
  dwellPct: number
  /** Physical juggling pace (beats/s); drives the sim's actual throw physics. */
  tempo: number
  /** Wall-clock playback multiplier, independent of `tempo`. Defaults to 1. */
  speed?: number
  playing: boolean
  layers: Layers
  follow: boolean
  overlay: boolean
  /** Exact scene background (any CSS color string). Host apps should read this from their own theme (e.g. Mantine's `--mantine-color-body`) rather than approximate it. Defaults to a dark fallback. */
  background?: string
  /** Selects the floor grid's light/dark palette. Defaults to true (dark). */
  dark?: boolean
  /** Called with a message when `pattern`/`preset` fail to build a sim, or null once it recovers. */
  onError?: (message: string | null) => void
  /** Called with the advisory violations from the latest successful build (empty when clean). */
  onWarnings?: (warnings: Violation[]) => void
}

export interface PatternAnimatorRef {
  clearTraces: () => void
  stepBeats: (dir: 1 | -1) => void
  stepFrame: (dir: 1 | -1) => void
  resetCamera: () => void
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
    {
      pattern,
      preset,
      dwellPct,
      tempo,
      speed = 1,
      playing,
      layers,
      follow,
      overlay,
      background = '#0b0e14',
      dark = true,
      onError,
      onWarnings,
    },
    ref,
  ) {
    const mountRef = useRef<HTMLDivElement>(null)
    const handleRef = useRef<AnimatorThreeHandle | null>(null)
    const tempoRef = useRef(tempo)
    tempoRef.current = tempo

    useEffect(() => {
      const el = mountRef.current
      if (!el) return
      const handle = mount(el, { tempo, speed, walk: 0, playing, layers, follow, overlay, background, dark })
      handleRef.current = handle
      return () => {
        handle.dispose()
        handleRef.current = null
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps -- one-time mount; updates flow through setOpts/setSim below
    }, [])

    useEffect(() => {
      handleRef.current?.setOpts({ tempo, speed, walk: 0, playing, layers, follow, overlay, background, dark })
    }, [tempo, speed, playing, layers, follow, overlay, background, dark])

    useEffect(() => {
      let cancelled = false
      parsePatternForAnimator(pattern)
        .then((vals) => {
          if (cancelled) return
          const p = PRESETS[preset]
          // Reads the live tempo via ref rather than depending on it directly:
          // tempo is meant to be tweaked smoothly during playback (see the
          // setOpts effect above) without resetting traces/camera on every
          // tick, so it isn't a dep here -- warnings just reflect whichever
          // tempo was current at the last pattern/preset/dwell rebuild.
          const { sim, warnings } = buildSim(vals, {
            dwellBeats: dwellPctToBeats(dwellPct),
            choreo: p.fn,
            choreoPeriod: p.period,
            tempo: tempoRef.current,
          })
          handleRef.current?.setSim(sim)
          onError?.(null)
          onWarnings?.(warnings)
        })
        .catch((err: unknown) => {
          if (cancelled) return
          handleRef.current?.setSim(null)
          onError?.(err instanceof Error ? err.message : String(err))
        })
      return () => {
        cancelled = true
      }
    }, [pattern, preset, dwellPct, onError, onWarnings])

    useImperativeHandle(
      ref,
      () => ({
        clearTraces: () => handleRef.current?.clearTraces(),
        stepBeats: (dir: 1 | -1) => handleRef.current?.stepBeats(dir, tempoRef.current),
        stepFrame: (dir: 1 | -1) => handleRef.current?.stepFrame(dir),
        resetCamera: () => handleRef.current?.resetCamera(),
      }),
      [],
    )

    return <div ref={mountRef} style={{ position: 'absolute', inset: 0 }} />
  },
)
