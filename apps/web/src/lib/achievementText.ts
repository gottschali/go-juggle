import type { Achievement } from '../api/achievements'
import { formatDuration } from './duration'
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
      : i18next.t('goals.achievementText.reached')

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
  return summary ? `${achievement.trick}: ${summary}` : achievement.trick
}

export function achievementShareText(achievement: Achievement) {
  const details = achievementText(achievement)
  if (achievement.kind === 'record') {
    return i18next.t('goals.achievementText.setNewPersonal', { details })
  }
  const type = achievement.kind === 'milestone' ? 'milestone' : 'goal'
  const amount =
    achievement.target == null
      ? ''
      : achievement.metric === 'duration'
        ? formatDuration(achievement.target)
        : i18next.t('goals.targetInCatches', {
            count: achievement.target,
            target: achievement.target.toLocaleString(),
          })
  const target = amount ? goalTargetSummary(amount, achievement.stat, achievement.side) : ''
  const subject = achievement.description || target || achievement.trick
  const trick =
    subject === achievement.trick
      ? ''
      : i18next.t('goals.achievementText.trick', { trick: achievement.trick })
  const targetNote =
    achievement.description && target ? i18next.t('goals.achievementText.target', { target }) : ''
  return i18next.t('goals.achievementText.achievedTypeSubject', {
    type,
    subject,
    trick,
    targetNote,
  })
}
