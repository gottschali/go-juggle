import { Button, Flex, Modal, Portal, Stack, Text, Title, VisuallyHidden } from '@mantine/core'
import { useState } from 'react'
import type { Achievement, AchievementCandidate } from '../../api/achievements'
import { Confetti } from '../../components/Confetti'
import { ShareIcon } from '../../icons'
import { formatDuration } from '../../lib/duration'
import { MilestoneProgress } from './MilestoneProgress'
import { AchievementShareForm } from './ShareAchievement'
import classes from './MilestoneCelebration.module.css'
import milestoneArt from './milestone-art.png'

export default function MilestoneCelebration({
  candidates,
  onClose,
}: {
  candidates: AchievementCandidate[]
  onClose: () => void
}) {
  const [sharing, setSharing] = useState(false)
  const [publishing, setPublishing] = useState(false)

  return (
    <>
      {!sharing && (
        <Portal>
          <Confetti burst={1} originY={0.58} />
        </Portal>
      )}
      <Modal
        opened
        title={
          sharing ? 'Share achievement' : <VisuallyHidden>Practice achievement</VisuallyHidden>
        }
        centered
        zIndex={450}
        closeOnClickOutside={!publishing}
        closeOnEscape={!publishing}
        withCloseButton={!publishing}
        onClose={onClose}
      >
        {sharing ? (
          <AchievementShareForm candidates={candidates} onPending={setPublishing} />
        ) : (
          <Stack>
            <MilestoneHighlight milestone={candidates[0].content} />
            {candidates[0].journey && (
              <MilestoneProgress
                milestone={candidates[0].content}
                journey={candidates[0].journey}
              />
            )}
            <Flex direction={{ base: 'column-reverse', xs: 'row' }} gap="xs">
              <Button variant="default" onClick={onClose} style={{ flex: '1 0 auto' }}>
                Keep juggling
              </Button>
              <Button
                leftSection={<ShareIcon size={16} />}
                onClick={() => setSharing(true)}
                style={{ flex: '1 0 auto' }}
              >
                Share milestone
              </Button>
            </Flex>
          </Stack>
        )}
      </Modal>
    </>
  )
}

export function MilestoneHighlight({ milestone }: { milestone: Achievement }) {
  const amount =
    milestone.target == null
      ? null
      : milestone.metric === 'duration'
        ? formatDuration(milestone.target)
        : `${milestone.target.toLocaleString()} ${milestone.target === 1 ? 'catch' : 'catches'}`
  const qualifier =
    milestone.stat === 'best' ? ' in one run' : milestone.stat === 'mean' ? ' on average' : ' total'
  const hand = milestone.side ? ` (${milestone.side} hand)` : ''
  const result = amount ? `${amount}${qualifier}${hand}` : milestone.description

  return (
    <Stack
      className={classes.hero}

      align="center"
      gap="xs"
      w="100%"
    >
      <img className={classes.trophy} src={milestoneArt} alt="" width={96} height={96} />
      <Title className={classes.result} order={2} ta="center">
        Milestone reached!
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
