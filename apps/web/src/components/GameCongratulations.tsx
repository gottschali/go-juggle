import { Button, Group, List, Modal, Stack, Text, ThemeIcon } from '@mantine/core'
import { achievedColor } from '../colors'
import { MilestoneIcon } from '../icons'
import { LEVELS } from '../lib/siteswapGame/levels'
import {
  achievementTitle,
  describeLevel,
  shareText,
  type Achievement,
} from '../lib/siteswapGame/share'
import { ShareButton } from './ShareButton'

interface GameCongratulationsProps {
  /** What was achieved; null keeps the screen closed. */
  achievement: Achievement | null
  onClose: () => void
}

/**
 * The screen for finishing the game or setting a hardcore record: the result,
 * every level in words and a button to share it, to challenge friends.
 */
export function GameCongratulations({ achievement, onClose }: GameCongratulationsProps) {
  return (
    <Modal opened={achievement !== null} onClose={onClose} title="Congratulations" centered>
      {achievement && (
        <Stack>
          <Group wrap="nowrap" align="flex-start">
            <ThemeIcon size={48} radius="xl" color={achievedColor}>
              <MilestoneIcon size={28} />
            </ThemeIcon>
            <Stack gap={2}>
              <Text fw={700} size="lg">
                {achievement.kind === 'hardcore-record'
                  ? 'A new hardcore record!'
                  : 'You cleared the game!'}
              </Text>
              <Text c="dimmed">{achievementTitle(achievement, LEVELS.length)}</Text>
            </Stack>
          </Group>
          <List size="sm" spacing={2}>
            {LEVELS.map((level) => (
              <List.Item key={level.number}>{describeLevel(level)}</List.Item>
            ))}
          </List>
          <Group justify="space-between">
            <Group gap="xs">
              <ShareButton
                size={22}
                content={() => ({
                  title: 'Siteswap Game',
                  text: shareText(achievement, LEVELS),
                  url: `${window.location.origin}/apps/game`,
                })}
              />
              <Text size="sm" c="dimmed">
                Challenge a friend
              </Text>
            </Group>
            <Button onClick={onClose}>Keep playing</Button>
          </Group>
        </Stack>
      )}
    </Modal>
  )
}
