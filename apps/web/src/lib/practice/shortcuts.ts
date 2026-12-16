import { cameraHeight, MB_PER_MINUTE, type Practice } from './usePractice'
import i18next from 'i18next'

/** The shortcuts of a phase, as pairs of what they do and their keys. */
export function shortcutsFor(phase: Practice['phase']): [what: string, keys: string][] {
  if (phase === 'stopped') {
    return [
      [i18next.t('ui.playOrPause', 'Play or pause'), i18next.t('ui.spaceOrK', 'Space or K')],
      [i18next.t('ui.stepOneFrame', 'Step one frame'), '← →'],
      [i18next.t('ui.jump1S', 'Jump 1 s'), i18next.t('ui.shift', 'Shift ← →')],
      [i18next.t('ui.jump5S', 'Jump 5 s'), 'J  L'],
      [i18next.t('ui.clipStartOrEndHere', 'Clip start or end here'), '[  ]'],
      [i18next.t('ui.backToTheClipStart', 'Back to the clip start'), 'Home'],
      [i18next.t('shared.backToLive', 'Back to live'), 'Enter'],
      [i18next.t('ui.drawOnThePicture', 'Draw on the picture'), 'D'],
      [
        i18next.t('ui.mirrorCropFullScreen', 'Mirror, crop, full screen'),
        i18next.t('ui.mCF', 'M  C  F'),
      ],
    ]
  }
  return [
    [i18next.t('ui.stopAndReplay', 'Stop and replay'), 'Space'],
    ['Mirror', 'M'],
    ['Crop', 'C'],
    ['Full screen', 'F'],
    [i18next.t('ui.leaveFullScreenOrCrop', 'Leave full screen or crop'), 'Esc'],
  ]
}

/** How much memory the buffer takes, in the words of its hint. */
export function keepHint(keep: number, phone: boolean): string {
  const rate = MB_PER_MINUTE[cameraHeight(phone) as keyof typeof MB_PER_MINUTE]
  const megabytes = Math.round((keep / 60) * rate)
  return phone
    ? i18next.t(
        'ui.aboutMegabytesMbOfMemoryAt480pIphoneMay',
        'About {{megabytes}} MB of memory at 480p. iPhone may close the tab if it runs short.',
        { megabytes },
      )
    : i18next.t(
        'ui.aboutMegabytesMbOfMemoryAt720pEnoughForA',
        'About {{megabytes}} MB of memory at 720p. Enough for a long endurance run.',
        { megabytes },
      )
}
