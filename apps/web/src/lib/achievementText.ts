import type { Achievement } from '../api/achievements'
import { formatDuration } from './duration'
import { goalSummary } from './goals'

export const achievementTitle = (achievement: Achievement) =>
  achievement.kind === 'record'
    ? 'New personal record!'
    : achievement.kind === 'milestone'
      ? 'Milestone reached!'
      : 'Goal reached!'

export function achievementText(achievement: Achievement) {
  if (achievement.kind === 'record' && achievement.value != null) {
    const value = (n: number) =>
      achievement.metric === 'duration'
        ? formatDuration(n)
        : `${n.toLocaleString()} ${n === 1 ? 'catch' : 'catches'}`
    const previous =
      achievement.previous != null ? ` (previous best: ${value(achievement.previous)})` : ''
    return `${achievement.trick}: ${value(achievement.value)}${previous}`
  }
  const summary = goalSummary({
    description: achievement.description,
    metric: achievement.metric ?? null,
    stat: achievement.stat ?? null,
    target: achievement.target ?? null,
    side: achievement.side,
  })
  return summary ? `${achievement.trick}: ${summary}` : achievement.trick
}

export function achievementShareText(achievement: Achievement) {
  const details = achievementText(achievement)
  if (achievement.kind === 'record') {
    return `I just set a new personal record on Go Juggle (juggle.ch)! ${details}.`
  }
  const type = achievement.kind === 'milestone' ? 'milestone' : 'goal'
  const amount =
    achievement.target == null
      ? ''
      : achievement.metric === 'duration'
        ? formatDuration(achievement.target)
        : `${achievement.target.toLocaleString()} ${achievement.target === 1 ? 'catch' : 'catches'}`
  const qualifier =
    achievement.stat === 'best'
      ? ' in one run'
      : achievement.stat === 'mean'
        ? ' on average'
        : ' total'
  const hand = achievement.side ? ` (${achievement.side} hand)` : ''
  const target = amount ? `${amount}${qualifier}${hand}` : ''
  const subject = achievement.description || target || achievement.trick
  const trick = subject === achievement.trick ? '' : ` for ${achievement.trick}`
  const context = achievement.description && target ? ` Target: ${target}.` : ''
  return `I just achieved my ${type} of “${subject}”${trick} on Go Juggle (juggle.ch)!${context}`
}
