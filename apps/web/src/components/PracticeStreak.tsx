import { Group, Text, Tooltip } from '@mantine/core'
import { StreakIcon } from '../icons'
import type { Activity } from '../api/types'
import { streakColor, streakOffColor, themeVar } from '../colors'
import { useTranslation } from 'react-i18next'

/**
 * The current practice streak, compact enough for a header: a flame and the
 * day count, with the nudge and the longest streak in its tooltip.
 */
export function PracticeStreak({ streak }: { streak: Activity['streak'] }) {
  const { t } = useTranslation()
  const alive = streak.current > 0
  const color = themeVar(alive ? streakColor : streakOffColor)
  const nudge = streak.practicedToday
    ? t('practice.streak.practicedToday')
    : alive
      ? t('practice.streak.todayKeep')
      : t('practice.streak.logPracticeStart')
  return (
    <Tooltip
      label={`${nudge} ${t('practice.streak.longestCountDays', { count: streak.longest })}`}
      events={{ hover: true, focus: true, touch: true }}
    >
      <Group gap={4} wrap="nowrap" align="center">
        <StreakIcon size={20} weight={alive ? 'fill' : 'regular'} color={color} aria-hidden />
        <Text fw={600} style={{ fontVariantNumeric: 'tabular-nums' }}>
          {streak.current} {t('practice.streak.dayStreak')}
        </Text>
      </Group>
    </Tooltip>
  )
}
