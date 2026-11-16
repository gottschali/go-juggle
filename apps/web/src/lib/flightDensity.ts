import { flightAt, type Flight } from '@gojuggle/video-tracker-core'

/** What of a flight its path is drawn from. */
export type FlightPath = Pick<Flight, 'tThrow' | 'tCatch' | 'x0' | 'y0' | 'vx' | 'vy' | 'a' | 'j'>

/** How many times the cells of the grid were passed through, row by row. */
export interface Density {
  columns: number
  rows: number
  counts: number[]
  /** The most any one cell was passed through. */
  max: number
}

/** Samples a second along each flight: enough that no cell on the path is skipped at 60 frames a second. */
const SAMPLES_PER_SEC = 120

/**
 * Where the balls were, over all the flights of a clip: the picture cut into
 * square cells of `cell` pixels, each counting the moments a ball was in it.
 * A ball that dwells in a cell counts more, which is the point of a heatmap.
 */
export function flightDensity(
  flights: readonly FlightPath[],
  width: number,
  height: number,
  cell: number,
): Density {
  const columns = Math.max(1, Math.ceil(width / cell))
  const rows = Math.max(1, Math.ceil(height / cell))
  const counts = new Array<number>(columns * rows).fill(0)
  let max = 0
  for (const flight of flights) {
    const steps = Math.max(2, Math.ceil((flight.tCatch - flight.tThrow) * SAMPLES_PER_SEC))
    for (let k = 0; k <= steps; k++) {
      const p = flightAt(flight, flight.tThrow + ((flight.tCatch - flight.tThrow) * k) / steps)
      const column = Math.floor(p.x / cell)
      const row = Math.floor(p.y / cell)
      if (column < 0 || column >= columns || row < 0 || row >= rows) continue
      const at = row * columns + column
      counts[at]++
      if (counts[at] > max) max = counts[at]
    }
  }
  return { columns, rows, counts, max }
}
