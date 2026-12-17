import type { Achievement } from '../api/achievements'
import { formatDuration } from './duration'
import { goalSummary } from './goals'
import i18next from 'i18next'
import { lowercaseFirst } from './translationText'

export function goalTargetSummary(amount: string, stat?: string, side?: string) {
  const qualifier =
    stat === 'best'
      ? i18next.t('sharing.inOneRun', 'in one run')
      : stat === 'mean'
        ? i18next.t('sharing.onAverage', 'on average')
        : lowercaseFirst(i18next.t('shared.total', 'Total'))
  return side
    ? i18next.t(
        'sharing.goalTargetWithQualifierAndHand',
        '{{amount}} {{qualifier}} ({{side}} hand)',
        {
          amount,
          qualifier,
          side,
        },
      )
    : i18next.t('sharing.goalTargetWithQualifier', '{{amount}} {{qualifier}}', {
        amount,
        qualifier,
      })
}

export const achievementTitle = (achievement: Achievement) =>
  achievement.kind === 'record'
    ? i18next.t('sharing.newPersonalRecord', 'New personal record!')
    : achievement.kind === 'milestone'
      ? i18next.t('shared.milestoneReached', 'Milestone reached!')
      : i18next.t('sharing.goalReached', 'Goal reached!')

export function achievementText(achievement: Achievement) {
  if (achievement.kind === 'record' && achievement.value != null) {
    const value = (n: number) =>
      achievement.metric === 'duration'
        ? formatDuration(n)
        : i18next.t('shared.nCatches', {
            defaultValue_one: '{{n}} catch',
            defaultValue_other: '{{n}} catches',
            count: n,
            n: n.toLocaleString(),
          })
    const previous =
      achievement.previous != null
        ? i18next.t('sharing.previousBestValue', '(previous best: {{value}})', {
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
    return i18next.t(
      'sharing.iJustSetANewPersonalRecordOnGoJuggle',
      'I just set a new personal record on Go Juggle (juggle.ch)! {{details}}.',
      { details },
    )
  }
  const type = achievement.kind === 'milestone' ? 'milestone' : 'goal'
  const amount =
    achievement.target == null
      ? ''
      : achievement.metric === 'duration'
        ? formatDuration(achievement.target)
        : i18next.t('shared.targetCatches', {
            defaultValue_one: '{{target}} catch',
            defaultValue_other: '{{target}} catches',
            count: achievement.target,
            target: achievement.target.toLocaleString(),
          })
  const target = amount ? goalTargetSummary(amount, achievement.stat, achievement.side) : ''
  const subject = achievement.description || target || achievement.trick
  const trick =
    subject === achievement.trick
      ? ''
      : i18next.t('sharing.forTrick', 'for {{trick}}', { trick: achievement.trick })
  const context =
    achievement.description && target
      ? i18next.t('sharing.target', 'Target: {{target}}.', { target })
      : ''
  return i18next.t(
    'sharing.iJustAchievedMyTypeOfSubjectTrickOnGo',
    'I just achieved my {{type}} of “{{subject}}”{{trick}} on Go Juggle (juggle.ch)!{{context}}',
    { type, subject, trick, context },
  )
}
