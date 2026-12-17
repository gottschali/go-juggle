import { Group, Paper, Stack, Text } from '@mantine/core'
import { StreakIcon } from '../icons'
import type { Activity } from '../api/types'
import { streakColor, streakOffColor, themeVar } from '../colors'
import { useTranslation } from 'react-i18next'

/** The current practice streak as a big number, with the longest one and a nudge. */
export function PracticeStreak({ streak }: { streak: Activity['streak'] }) {
  const { t } = useTranslation()
  const alive = streak.current > 0
  return (
    <Paper p="md" radius="md">
      <Group gap="md" wrap="nowrap">
        <StreakIcon
          size={56}
          weight={alive ? 'fill' : 'regular'}
          color={themeVar(alive ? streakColor : streakOffColor)}
        />
        <Stack gap={0}>
          <Group gap={8} align="baseline">
            <Text fz={48} fw={800} lh={1} style={{ fontVariantNumeric: 'tabular-nums' }}>
              {streak.current}
            </Text>
            <Text size="lg" fw={600}>
              {t('practice.streak.dayStreak')}
            </Text>
          </Group>
          <Text size="sm" c="dimmed">
            {streak.practicedToday
              ? t('practice.streak.practicedToday')
              : alive
                ? t('practice.streak.todayKeep')
                : t('practice.streak.logPracticeStart')}{' '}
            {t('practice.streak.longestCountDays', { count: streak.longest })}
          </Text>
        </Stack>
      </Group>
    </Paper>
  )
}
