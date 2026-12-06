import { cameraHeight, MB_PER_MINUTE, type Practice } from './usePractice'

/** The shortcuts of a phase, as pairs of what they do and their keys. */
export function shortcutsFor(phase: Practice['phase']): [what: string, keys: string][] {
  if (phase === 'stopped') {
    return [
      ['Play or pause', 'Space or K'],
      ['Step one frame', '← →'],
      ['Jump 1 s', 'Shift ← →'],
      ['Jump 5 s', 'J  L'],
      ['Clip start or end here', '[  ]'],
      ['Back to the clip start', 'Home'],
      ['Back to live', 'Enter'],
      ['Draw on the picture', 'D'],
      ['Mirror, crop, full screen', 'M  C  F'],
    ]
  }
  return [
    ['Stop and replay', 'Space'],
    ['Mirror', 'M'],
    ['Crop', 'C'],
    ['Full screen', 'F'],
    ['Leave full screen or crop', 'Esc'],
  ]
}

/** How much memory the buffer takes, in the words of its hint. */
export function keepHint(keep: number, phone: boolean): string {
  const rate = MB_PER_MINUTE[cameraHeight(phone) as keyof typeof MB_PER_MINUTE]
  const megabytes = Math.round((keep / 60) * rate)
  return phone
    ? `About ${megabytes} MB of memory at 480p. iPhone may close the tab if it runs short.`
    : `About ${megabytes} MB of memory at 720p. Enough for a long endurance run.`
}
