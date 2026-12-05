import { Stack, Text } from '@mantine/core'
import {
  fetchLogAchievements,
  fetchMarkedGoalAchievement,
  type AchievementCandidate,
} from '../api/achievements'
import type { Goal } from '../api/types'
import { achievedColor } from '../colors'
import { MilestoneIcon } from '../icons'
import { ShareAchievement } from '../pages/profile/ShareAchievement'
import { showMilestoneCelebration } from './milestoneCelebration'
import { achievementText, achievementTitle } from './achievementText'

async function showAchievements(id: string, events: AchievementCandidate[]) {
  const first = events[0]
  if (!first) return
  if (first.content.kind === 'milestone' && showMilestoneCelebration(events)) return
  const toasts = await import('@mantine/notifications')
  const toastId = `achievement:${id}`
  const toast = {
    id: toastId,
    title: achievementTitle(first.content),
    color: achievedColor,
    icon: <MilestoneIcon size={18} />,
    autoClose: 12_000,
    message: (
      <Stack gap="xs" align="flex-start">
        <Text size="sm">{achievementText(first.content)}</Text>
        <ShareAchievement
          candidates={events}
          onOpen={() => {
            toasts.notifications.update({ ...toast, autoClose: false })
          }}
          onClose={() => toasts.notifications.hide(toastId)}
        />
      </Stack>
    ),
  }
  toasts.notifications.show(toast)
}

export async function celebrateLog(id: string) {
  await showAchievements(id, await fetchLogAchievements(id))
}

export async function celebrateGoal(goal: Goal) {
  await showAchievements(goal.id, [await fetchMarkedGoalAchievement(goal.id)])
}
