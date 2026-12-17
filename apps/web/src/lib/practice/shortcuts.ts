import { cameraHeight, MB_PER_MINUTE, type Practice } from './usePractice'
import i18next from 'i18next'

/** The shortcuts of a phase, as pairs of what they do and their keys. */
export function shortcutsFor(phase: Practice['phase']): [what: string, keys: string][] {
  if (phase === 'stopped') {
    return [
      [i18next.t('practice.shortcuts.playPause'), i18next.t('practice.shortcuts.spaceK')],
      [i18next.t('practice.shortcuts.stepFrame'), '← →'],
      [i18next.t('practice.shortcuts.jump1S'), i18next.t('practice.shortcuts.shift')],
      [i18next.t('practice.shortcuts.jump5S'), 'J  L'],
      [i18next.t('practice.shortcuts.clipStartEnd'), '[  ]'],
      [i18next.t('practice.shortcuts.backClipStart'), 'Home'],
      [i18next.t('common.backLive'), 'Enter'],
      [i18next.t('practice.shortcuts.drawPicture'), 'D'],
      [i18next.t('practice.shortcuts.mirrorCropFull'), i18next.t('practice.shortcuts.mCF')],
    ]
  }
  return [
    [i18next.t('practice.shortcuts.stopReplay'), 'Space'],
    ['Mirror', 'M'],
    ['Crop', 'C'],
    ['Full screen', 'F'],
    [i18next.t('practice.shortcuts.leaveFullScreen'), 'Esc'],
  ]
}

/** How much memory the buffer takes, in the words of its hint. */
export function keepHint(keep: number, phone: boolean): string {
  const rate = MB_PER_MINUTE[cameraHeight(phone) as keyof typeof MB_PER_MINUTE]
  const megabytes = Math.round((keep / 60) * rate)
  return phone
    ? i18next.t('practice.shortcuts.megabytesMBMemory480p', { megabytes })
    : i18next.t('practice.shortcuts.megabytesMBMemory', { megabytes })
}
