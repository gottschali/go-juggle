import { Loader, Modal, Paper, Stack } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import { achievementQueries } from '../api/achievements'
import type { Goal } from '../api/types'
import { AchievementSnapshot } from '../pages/profile/AchievementSnapshot'
import { ShareAchievement } from '../pages/profile/ShareAchievement'
import { ErrorAlert } from './ErrorAlert'
import { failedText, loadingText } from '../lib/translationText'
import { useTranslation } from 'react-i18next'
import { noun } from '../lib/noun'

/**
 * Shares a goal: what the link will show (the goal reached, or its
 * progress so far), and the button that makes the link.
 */
export function GoalShareModal({ goal, onClose }: { goal: Goal; onClose: () => void }) {
  const { t } = useTranslation()
  const query = useQuery(achievementQueries.goal(goal.id))
  return (
    <Modal opened onClose={onClose} title={t('common.share')} centered>
      {query.isError ? (
        <ErrorAlert error={query.error} title={failedText('load', noun('goal', 1))} />
      ) : !query.data ? (
        <Loader aria-label={loadingText(noun('goal', 1))} />
      ) : (
        <Stack>
          <Paper p="md">
            <AchievementSnapshot achievement={query.data.content} />
          </Paper>
          <ShareAchievement candidate={query.data} />
        </Stack>
      )}
    </Modal>
  )
}
