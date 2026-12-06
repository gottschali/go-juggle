import { describe, expect, it } from 'vitest'
import { practiceAction } from './keys'

const key = (k: string, extra: { shiftKey?: boolean; ctrlKey?: boolean } = {}) => ({
  key: k,
  shiftKey: false,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  ...extra,
})

describe('practiceAction', () => {
  it('means nothing before the camera is on', () => {
    expect(practiceAction(key(' '), 'idle')).toBeUndefined()
    expect(practiceAction(key('f'), 'idle')).toBeUndefined()
  })

  it('stops with Space while live, and has no replay keys', () => {
    expect(practiceAction(key(' '), 'live')).toBe('stop')
    expect(practiceAction(key('k'), 'live')).toBeUndefined()
    expect(practiceAction(key('ArrowLeft'), 'live')).toBeUndefined()
  })

  it('has mirror, crop and full screen in both phases, in either case', () => {
    for (const phase of ['live', 'stopped'] as const) {
      expect(practiceAction(key('M'), phase)).toBe('mirror')
      expect(practiceAction(key('c'), phase)).toBe('crop')
      expect(practiceAction(key('F'), phase)).toBe('fullscreen')
      expect(practiceAction(key('Escape'), phase)).toBe('escape')
    }
  })

  it('steps, jumps and trims a replay', () => {
    expect(practiceAction(key(' '), 'stopped')).toBe('playPause')
    expect(practiceAction(key('k'), 'stopped')).toBe('playPause')
    expect(practiceAction(key('ArrowLeft'), 'stopped')).toBe('stepBack')
    expect(practiceAction(key('ArrowRight', { shiftKey: true }), 'stopped')).toBe('forward1')
    expect(practiceAction(key('J'), 'stopped')).toBe('back5')
    expect(practiceAction(key('l'), 'stopped')).toBe('forward5')
    expect(practiceAction(key('['), 'stopped')).toBe('startHere')
    expect(practiceAction(key(']'), 'stopped')).toBe('endHere')
    expect(practiceAction(key('Home'), 'stopped')).toBe('toStart')
    expect(practiceAction(key('Enter'), 'stopped')).toBe('live')
    expect(practiceAction(key('d'), 'stopped')).toBe('draw')
    expect(practiceAction(key('d'), 'live')).toBeUndefined()
  })

  it('leaves the browser its own shortcuts', () => {
    expect(practiceAction(key('c', { ctrlKey: true }), 'stopped')).toBeUndefined()
  })
})
