import { useEffect, useEffectEvent } from 'react'
import type { PracticePhase } from './usePractice'

/** What a key does in practice mode. */
export type PracticeAction =
  | 'stop'
  | 'playPause'
  | 'stepBack'
  | 'stepForward'
  | 'back1'
  | 'forward1'
  | 'back5'
  | 'forward5'
  | 'startHere'
  | 'endHere'
  | 'toStart'
  | 'live'
  | 'mirror'
  | 'crop'
  | 'fullscreen'
  | 'draw'
  | 'escape'

/** The action a key press means in a phase, or undefined if it means none. */
export function practiceAction(
  event: Pick<KeyboardEvent, 'key' | 'shiftKey' | 'ctrlKey' | 'metaKey' | 'altKey'>,
  phase: PracticePhase,
): PracticeAction | undefined {
  if (event.ctrlKey || event.metaKey || event.altKey || phase === 'idle') return undefined
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key
  switch (key) {
    case 'm':
      return 'mirror'
    case 'c':
      return 'crop'
    case 'f':
      return 'fullscreen'
    case 'Escape':
      return 'escape'
  }
  if (phase === 'live') return key === ' ' ? 'stop' : undefined
  switch (key) {
    case ' ':
    case 'k':
      return 'playPause'
    case 'ArrowLeft':
      return event.shiftKey ? 'back1' : 'stepBack'
    case 'ArrowRight':
      return event.shiftKey ? 'forward1' : 'stepForward'
    case 'd':
      return 'draw'
    case 'j':
      return 'back5'
    case 'l':
      return 'forward5'
    case '[':
      return 'startHere'
    case ']':
      return 'endHere'
    case 'Home':
      return 'toStart'
    case 'Enter':
      return 'live'
  }
  return undefined
}

/**
 * Whether a key press belongs to the element it came from: a field or a
 * slider takes every key; a button or link takes the two that press it.
 */
function takesKey(target: EventTarget | null, key: string): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (
    target.isContentEditable ||
    ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) ||
    target.getAttribute('role') === 'slider'
  )
    return true
  return ['BUTTON', 'A'].includes(target.tagName) && (key === ' ' || key === 'Enter')
}

/** Runs the handler for each key press that means something, while enabled. */
export function usePracticeKeys(
  phase: PracticePhase,
  enabled: boolean,
  run: (action: PracticeAction) => void,
) {
  const onAction = useEffectEvent(run)
  useEffect(() => {
    if (!enabled) return
    const onKey = (event: KeyboardEvent) => {
      const action = practiceAction(event, phase)
      if (!action) return
      if (takesKey(event.target, event.key)) return
      event.preventDefault()
      onAction(action)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [phase, enabled])
}

/**
 * What the keys that move a replay do, shared by the practice replay and
 * the analysed video; true if the action was one of them.
 */
export function runReplayAction(
  action: PracticeAction,
  replay: {
    togglePlay: () => void
    step: (by: number) => void
    startHere: () => void
    endHere: () => void
    toStart: () => void
  },
): boolean {
  switch (action) {
    case 'playPause':
      replay.togglePlay()
      return true
    case 'stepBack':
      replay.step(-1 / 30)
      return true
    case 'stepForward':
      replay.step(1 / 30)
      return true
    case 'back1':
      replay.step(-1)
      return true
    case 'forward1':
      replay.step(1)
      return true
    case 'back5':
      replay.step(-5)
      return true
    case 'forward5':
      replay.step(5)
      return true
    case 'startHere':
      replay.startHere()
      return true
    case 'endHere':
      replay.endHere()
      return true
    case 'toStart':
      replay.toStart()
      return true
    default:
      return false
  }
}
