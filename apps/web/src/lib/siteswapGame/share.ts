// The text a player shares to challenge friends: what they achieved, the
// levels in words, and where to play.

import type { GameLevel } from './levels'
import i18next from 'i18next'

export type Achievement =
  | { kind: 'finished'; hardcore: boolean }
  | { kind: 'hardcore-record'; levels: number }

/** One line for a level: its name, props, throw height and pace. */
export const describeLevel = (level: GameLevel): string =>
  i18next.t('game.share.levelNumberName', {
    number: level.number,
    name: level.name,
    props: level.props,
    maxHeight: level.maxHeight,
    beatSeconds: level.beatSeconds,
  })

export function achievementTitle(achievement: Achievement, levelCount: number): string {
  if (achievement.kind === 'hardcore-record') {
    return i18next.t('game.share.levelsLevelCountRow', { levels: achievement.levels, levelCount })
  }
  return achievement.hardcore
    ? i18next.t('game.share.levelCountLevelsClearedHardcore', { levelCount })
    : i18next.t('game.share.levelCountLevelsCleared', {
        levelCount,
      })
}

/** The message to share: the result, every level in words, a challenge and the link. */
export function shareText(achievement: Achievement, levels: GameLevel[]): string {
  const headline =
    achievement.kind === 'hardcore-record'
      ? i18next.t('game.share.clearedLevelsRow', { levels: achievement.levels })
      : achievement.hardcore
        ? i18next.t('game.share.clearedLengthLevelsHardcore', { length: levels.length })
        : i18next.t('game.share.clearedLengthLevels', { length: levels.length })
  return [headline, '', ...levels.map(describeLevel), '', i18next.t('game.share.beat')].join('\n')
}
