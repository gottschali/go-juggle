import { describe, expect, it } from 'vitest'
import { seekPlayhead, startPlayhead, togglePlayhead } from './useWalkPlayback'

describe('startPlayhead', () => {
  it('plays a new walk from its start when it autoplays', () => {
    expect(startPlayhead(5, true)).toEqual({ position: 0, playing: true })
  })
  it('shows a walk whole, paused, when it does not', () => {
    expect(startPlayhead(5, false)).toEqual({ position: 5, playing: false })
  })
  it('has nothing to play in a walk without steps', () => {
    expect(startPlayhead(0, true)).toEqual({ position: 0, playing: false })
  })
})

describe('togglePlayhead', () => {
  it('pauses a playing walk where it is', () => {
    expect(togglePlayhead({ position: 2, playing: true }, 5)).toEqual({
      position: 2,
      playing: false,
    })
  })
  it('plays a paused walk on from where it is', () => {
    expect(togglePlayhead({ position: 2, playing: false }, 5)).toEqual({
      position: 2,
      playing: true,
    })
  })
  it('plays a finished walk again from the start', () => {
    expect(togglePlayhead({ position: 5, playing: false }, 5)).toEqual({
      position: 0,
      playing: true,
    })
  })
})

describe('seekPlayhead', () => {
  it('pauses at the step', () => {
    expect(seekPlayhead(3, 5)).toEqual({ position: 3, playing: false })
  })
  it('stays within the walk', () => {
    expect(seekPlayhead(-2, 5).position).toBe(0)
    expect(seekPlayhead(99, 5).position).toBe(5)
  })
})
