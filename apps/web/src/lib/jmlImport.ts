import { dwellBeatsToPct, type EventChoreo } from '@gojuggle/animator-core'
import { JmlError, jmlToChoreo, parseJml } from '@gojuggle/jif-io'

/** A Juggling Lab pattern read into the animator's choreography editor. */
export interface JmlImport {
  /** The siteswap the movement is fitted onto: the pattern's own, else the one shown. */
  pattern: string
  doc: EventChoreo
  /** Beats per second, from the pattern's timing. */
  tempo: number
  /** The pattern's dwell on the animator's 0-100 dwell control. */
  dwellPct: number
  title?: string
  /** Whether its throws land well off the beats (a hand-edited pattern, or the wrong siteswap). */
  offBeat: boolean
}

// Mean misfit per throw, in beats squared, above which the import says its
// throws are off the beat: hand-edited Juggling Lab patterns stay under it.
const OFF_BEAT_MISFIT = 0.3

/**
 * Reads a Juggling Lab JML pattern (a <pattern>, a whole .jml file, or a
 * pattern list's first JML pattern) as a movement for the editor. Its
 * <basepattern>'s siteswap says which beats the events fall on; a pattern
 * without one is fitted onto `shownPattern`. Throws an Error saying why,
 * when the text is not a pattern it can read.
 */
export function importJml(text: string, shownPattern: string): JmlImport {
  try {
    const p = parseJml(text)
    const pattern = p.base?.pattern || shownPattern
    const c = jmlToChoreo(p, pattern)
    return {
      pattern,
      doc: c.doc,
      tempo: c.tempo,
      dwellPct: Math.round(Math.min(100, Math.max(0, dwellBeatsToPct(c.dwell)))),
      ...(p.title && { title: p.title }),
      offBeat: c.misfit > OFF_BEAT_MISFIT,
    }
  } catch (err) {
    if (err instanceof JmlError)
      throw new Error(`Not a pattern the animator can read: ${err.message}`, { cause: err })
    throw err
  }
}
