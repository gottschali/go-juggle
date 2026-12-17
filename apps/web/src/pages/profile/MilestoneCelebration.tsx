import { Button, Flex, Modal, Portal, Stack, Text, Title, VisuallyHidden } from '@mantine/core'
import type { Achievement, AchievementCandidate } from '../../api/achievements'
import { Confetti } from '../../components/Confetti'
import { formatDuration } from '../../lib/duration'
import { goalTargetSummary } from '../../lib/achievementText'
import { MilestoneProgress } from './MilestoneProgress'
import { ShareAchievement } from './ShareAchievement'
import classes from './MilestoneCelebration.module.css'
import milestoneArt from './milestone-art.png'
import { useTranslation } from 'react-i18next'

export default function MilestoneCelebration({
  candidates,
  onClose,
}: {
  candidates: AchievementCandidate[]
  onClose: () => void
}) {
  const { t } = useTranslation()
  const milestone = candidates[0]
  return (
    <>
      <Portal>
        <Confetti burst={1} originY={0.58} />
      </Portal>
      <Modal
        opened
        title={
          <VisuallyHidden>
            {t('profile.practiceAchievement', 'Practice achievement')}
          </VisuallyHidden>
        }
        centered
        zIndex={450}
        onClose={onClose}
      >
        <Stack>
          <MilestoneHighlight milestone={milestone.content} />
          {milestone.journey && (
            <MilestoneProgress milestone={milestone.content} journey={milestone.journey} />
          )}
          <Flex direction={{ base: 'column-reverse', xs: 'row' }} gap="xs">
            <Button variant="default" onClick={onClose}>
              {t('profile.keepJuggling', 'Keep juggling')}
            </Button>
            <ShareAchievement
              candidate={milestone}
              label={t('profile.shareMilestone', 'Share milestone')}
            />
          </Flex>
        </Stack>
      </Modal>
    </>
  )
}

export function MilestoneHighlight({ milestone }: { milestone: Achievement }) {
  const { t } = useTranslation()
  const amount =
    milestone.target == null
      ? null
      : milestone.metric === 'duration'
        ? formatDuration(milestone.target)
        : t('shared.targetCatches', {
            defaultValue_one: '{{target}} catch',
            defaultValue_other: '{{target}} catches',
            count: milestone.target,
            target: milestone.target.toLocaleString(),
          })
  const result = amount
    ? goalTargetSummary(amount, milestone.stat, milestone.side)
    : milestone.description

  return (
    <Stack
      className={classes.hero}

      align="center"
      gap="xs"
      w="100%"
    >
      <img className={classes.trophy} src={milestoneArt} alt="" width={96} height={96} />
      <Title className={classes.result} order={2} ta="center">
        {t('shared.milestoneReached', 'Milestone reached!')}
      </Title>
      <Text className={classes.result} size="xl" fw={700} ta="center">
        {milestone.trick}
      </Text>
      {result && (
        <Text className={classes.result} ta="center">
          {result}
        </Text>
      )}
    </Stack>
  )
}
