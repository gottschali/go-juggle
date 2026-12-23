import type { Achievement } from '../api/achievements'
import { formatDuration, formatMetricValue } from './duration'
import { goalSummary } from './goals'
import i18next from 'i18next'
import { lowercaseFirst } from './translationText'

export function goalTargetSummary(amount: string, stat?: string, side?: string) {
  const qualifier =
    stat === 'best'
      ? i18next.t('goals.achievementText.run')
      : stat === 'mean'
        ? i18next.t('goals.achievementText.average')
        : lowercaseFirst(i18next.t('common.total'))
  return side
    ? i18next.t('goals.achievementText.amountQualifierSide', {
        amount,
        qualifier,
        side,
      })
    : i18next.t('goals.achievementText.amountQualifier', {
        amount,
        qualifier,
      })
}

export const achievementTitle = (achievement: Achievement) =>
  achievement.kind === 'record'
    ? i18next.t('goals.achievementText.newPersonalRecord')
    : achievement.kind === 'milestone'
      ? i18next.t('goals.milestoneReached')
      : achievement.kind === 'progress'
        ? i18next.t('goals.achievementText.workingOnGoal')
        : i18next.t('goals.achievementText.reached')

/** A goal's current figure on a progress share, e.g. "57" or "1m 30s", or null without logs. */
export function achievementCurrent(achievement: Achievement): string | null {
  if (achievement.kind !== 'progress' || achievement.value == null || !achievement.metric)
    return null
  return formatMetricValue(
    achievement.metric,
    achievement.value,
    achievement.stat === 'mean' ? 1 : 0,
  )
}

export function achievementText(achievement: Achievement) {
  if (achievement.kind === 'record' && achievement.value != null) {
    const value = (n: number) =>
      achievement.metric === 'duration'
        ? formatDuration(n)
        : i18next.t('goals.achievementText.nCatches', { count: n, n: n.toLocaleString() })
    const previous =
      achievement.previous != null
        ? i18next.t('goals.achievementText.previousBestValue', {
            value: value(achievement.previous),
          })
        : ''
    return `${achievement.trick}: ${value(achievement.value)}${previous}`
  }
  const summary = goalSummary({
    description: achievement.description,
    metric: achievement.metric ?? null,
    stat: achievement.stat ?? null,
    target: achievement.target ?? null,
    side: achievement.side,
  })
  const current = achievementCurrent(achievement)
  const now = current ? ` ${i18next.t('common.nowCurrent', { current })}` : ''
  return summary ? `${achievement.trick}: ${summary}${now}` : achievement.trick
}

export function achievementShareText(achievement: Achievement) {
  const details = achievementText(achievement)
  if (achievement.kind === 'record') {
    return i18next.t('goals.achievementText.setNewPersonal', { details })
  }
  const type = achievement.kind === 'milestone' ? 'milestone' : 'goal'
  const amountOf = (n: number) =>
    achievement.metric === 'duration'
      ? formatDuration(n)
      : i18next.t('goals.targetInCatches', { count: n, target: n.toLocaleString() })
  const amount = achievement.target == null ? '' : amountOf(achievement.target)
  const target = amount ? goalTargetSummary(amount, achievement.stat, achievement.side) : ''
  const subject = achievement.description || target || achievement.trick
  // Each optional part brings its own leading space.
  const trick =
    subject === achievement.trick
      ? ''
      : ` ${i18next.t('goals.achievementText.trick', { trick: achievement.trick })}`
  if (achievement.kind === 'progress') {
    const current = achievementCurrent(achievement)
    const progress =
      current && amount
        ? ` ${i18next.t('goals.achievementText.soFarValueOfTarget', { value: current, target: amount })}`
        : ''
    return i18next.t('goals.achievementText.workingTowardsSubject', { subject, trick, progress })
  }
  const targetNote =
    achievement.description && target
      ? ` ${i18next.t('goals.achievementText.target', { target })}`
      : ''
  return i18next.t('goals.achievementText.achievedTypeSubject', {
    type,
    subject,
    trick,
    targetNote,
  })
}
