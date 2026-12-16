// The text a player shares to challenge friends: what they achieved, the
// levels in words, and where to play.

import type { GameLevel } from './levels'
import i18next from 'i18next'

export type Achievement =
  | { kind: 'finished'; hardcore: boolean }
  | { kind: 'hardcore-record'; levels: number }

/** One line for a level: its name, props, throw height and pace. */
export const describeLevel = (level: GameLevel): string =>
  i18next.t(
    'sharing.levelNumberNamePropsBallsThrowsUpToMax',
    'Level {{number}}, {{name}}: {{props}} balls, throws up to {{maxHeight}}, {{beatSeconds}} s per throw',
    {
      number: level.number,
      name: level.name,
      props: level.props,
      maxHeight: level.maxHeight,
      beatSeconds: level.beatSeconds,
    },
  )

export function achievementTitle(achievement: Achievement, levelCount: number): string {
  if (achievement.kind === 'hardcore-record') {
    return i18next.t(
      'sharing.levelsOfLevelCountLevelsInARowOnHardcore',
      '{{levels}} of {{levelCount}} levels in a row on hardcore',
      { levels: achievement.levels, levelCount },
    )
  }
  return achievement.hardcore
    ? i18next.t(
        'sharing.allLevelCountLevelsClearedOnHardcore',
        'All {{levelCount}} levels cleared on hardcore',
        { levelCount },
      )
    : i18next.t('sharing.allLevelCountLevelsCleared', 'All {{levelCount}} levels cleared', {
        levelCount,
      })
}

/** The message to share: the result, every level in words, a challenge and the link. */
export function shareText(achievement: Achievement, levels: GameLevel[]): string {
  const headline =
    achievement.kind === 'hardcore-record'
      ? i18next.t(
          'sharing.iClearedLevelsInARowOnHardcoreInThe',
          'I cleared {{levels}} levels in a row on hardcore in the Siteswap Game, where you juggle siteswaps with your keyboard or fingers instead of balls.',
          { levels: achievement.levels },
        )
      : achievement.hardcore
        ? i18next.t(
            'sharing.iClearedAllLengthLevelsOnHardcoreFail',
            'I cleared all {{length}} levels on hardcore (fail once and start over) of the Siteswap Game, where you juggle siteswaps with your keyboard or fingers instead of balls.',
            { length: levels.length },
          )
        : i18next.t(
            'sharing.iClearedAllLengthLevelsOfTheSiteswapGame',
            'I cleared all {{length}} levels of the Siteswap Game, where you juggle siteswaps with your keyboard or fingers instead of balls.',
            { length: levels.length },
          )
  return [
    headline,
    '',
    ...levels.map(describeLevel),
    '',
    i18next.t('sharing.canYouBeatThat', 'Can you beat that?'),
  ].join('\n')
}
