import { describe, expect, it } from 'vitest'
import { flightDensity, type FlightPath } from './flightDensity'

/** A ball that does not move for a second, at a point. */
const hovering = (x0: number, y0: number): FlightPath => ({
  tThrow: 0,
  tCatch: 1,
  x0,
  y0,
  vx: 0,
  vy: 0,
  a: 0,
  j: 0,
})

describe('flightDensity', () => {
  it('has a cell for every part of the picture', () => {
    const d = flightDensity([], 100, 50, 10)
    expect([d.columns, d.rows, d.counts.length, d.max]).toEqual([10, 5, 50, 0])
  })

  it('counts a flight in the cell it passes through, and only there', () => {
    const d = flightDensity([hovering(25, 15)], 100, 50, 10)
    const at = 1 * d.columns + 2
    expect(d.counts[at]).toBe(d.max)
    expect(d.max).toBeGreaterThan(0)
    expect(d.counts.reduce((sum, n) => sum + n, 0)).toBe(d.max)
  })

  it('counts a ball that dwells more than one that passes', () => {
    const dwelling = flightDensity([hovering(5, 5), hovering(5, 5)], 100, 50, 10)
    const once = flightDensity([hovering(5, 5)], 100, 50, 10)
    expect(dwelling.max).toBe(2 * once.max)
  })

  it('leaves out what is outside the picture', () => {
    expect(flightDensity([hovering(500, 500)], 100, 50, 10).max).toBe(0)
  })
})
