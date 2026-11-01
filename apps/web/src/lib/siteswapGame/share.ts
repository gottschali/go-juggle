// The text a player shares to challenge friends: what they achieved, the
// levels in words, and where to play.

import type { GameLevel } from './levels'

export type Achievement =
  { kind: 'finished'; hardcore: boolean } | { kind: 'hardcore-record'; levels: number }

/** One line for a level: its name, props, throw height and pace. */
export const describeLevel = (level: GameLevel): string =>
  `Level ${level.number}, ${level.name}: ${level.props} balls, throws up to ${level.maxHeight}, ${level.beatSeconds} s per throw`

export function achievementTitle(achievement: Achievement, levelCount: number): string {
  if (achievement.kind === 'hardcore-record') {
    return `${achievement.levels} of ${levelCount} levels in a row on hardcore`
  }
  return achievement.hardcore
    ? `All ${levelCount} levels cleared on hardcore`
    : `All ${levelCount} levels cleared`
}

/** The message to share: the result, every level in words, a challenge and the link. */
export function shareText(achievement: Achievement, levels: GameLevel[]): string {
  const headline =
    achievement.kind === 'hardcore-record'
      ? `I cleared ${achievement.levels} of ${levels.length} levels in a row on hardcore in the Siteswap Game, where you juggle siteswaps with your keyboard or fingers instead of balls.`
      : `I cleared all ${levels.length} levels${achievement.hardcore ? ' on hardcore (fail once and start over)' : ''} of the Siteswap Game, where you juggle siteswaps with your keyboard or fingers instead of balls.`
  return [headline, '', ...levels.map(describeLevel), '', 'Can you beat that?'].join('\n')
}
