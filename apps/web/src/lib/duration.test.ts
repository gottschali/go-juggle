import { describe, expect, it } from 'vitest'
import {
  formatClock,
  formatDuration,
  formatLogValue,
  formatMetricValue,
  splitDuration,
} from './duration'

describe('splitDuration', () => {
  it('splits seconds into hours, minutes, and seconds', () => {
    expect(splitDuration(3725)).toEqual({ hours: 1, minutes: 2, seconds: 5 })
    expect(splitDuration(59)).toEqual({ hours: 0, minutes: 0, seconds: 59 })
  })
  it('rounds and clamps at zero', () => {
    expect(splitDuration(89.6)).toEqual({ hours: 0, minutes: 1, seconds: 30 })
    expect(splitDuration(-5)).toEqual({ hours: 0, minutes: 0, seconds: 0 })
  })
})

describe('formatDuration', () => {
  it('drops leading zero units and pads the rest', () => {
    expect(formatDuration(45)).toBe('45s')
    expect(formatDuration(125)).toBe('2m 05s')
    expect(formatDuration(3725)).toBe('1h 02m 05s')
    expect(formatDuration(0)).toBe('0s')
    expect(formatDuration(58 * 3600 + 21 * 60)).toBe('58h 21m')
  })
})

describe('formatMetricValue', () => {
  it('formats durations as h/m/s and catches as numbers', () => {
    expect(formatMetricValue('duration', 90)).toBe('1m 30s')
    expect(formatMetricValue('catches', 41.6)).toBe('42')
    expect(formatMetricValue('catches', 41.66, 1)).toBe('41.7')
  })
})

describe('formatClock', () => {
  it('shows minutes and seconds, and hours once there are any', () => {
    expect(formatClock(5)).toBe('0:05')
    expect(formatClock(245)).toBe('4:05')
    expect(formatClock(3725)).toBe('1:02:05')
  })
})

describe('formatLogValue', () => {
  it('says what one log measured, both readings of a run measured both ways', () => {
    expect(formatLogValue({ metric: 'catches', maxValue: 42 })).toBe('42 catches')
    expect(formatLogValue({ metric: 'duration', maxValue: 65 })).toBe(formatDuration(65))
    expect(formatLogValue({ metric: 'catches', maxValue: 302, durationSeconds: 100 })).toBe(
      `302 catches in ${formatDuration(100)}`,
    )
  })
})
