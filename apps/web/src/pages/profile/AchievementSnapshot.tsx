import { Progress, Stack, Text, Title } from '@mantine/core'
import type { Achievement } from '../../api/achievements'
import { openGoalColor } from '../../colors'
import { achievementText, achievementTitle } from '../../lib/achievementText'
import { MilestoneHighlight } from './MilestoneCelebration'

/**
 * What a shared achievement shows: a milestone's highlight, a record or
 * goal as a title and a line, and a goal still in progress with a bar of
 * how far it got.
 */
export function AchievementSnapshot({ achievement }: { achievement: Achievement }) {
  if (achievement.kind === 'milestone') return <MilestoneHighlight milestone={achievement} />
  const progress =
    achievement.kind === 'progress' && achievement.value != null && achievement.target
      ? Math.min(1, achievement.value / achievement.target)
      : null
  return (
    <Stack gap="xs" w="100%">
      <Title order={2}>{achievementTitle(achievement)}</Title>
      <Text>{achievementText(achievement)}</Text>
      {progress != null ? (
        <Progress value={progress * 100} color={openGoalColor} aria-hidden />
      ) : null}
    </Stack>
  )
}
