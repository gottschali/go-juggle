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
import { useTranslation } from 'react-i18next'

interface GameCongratulationsProps {
  /** What was achieved; null keeps the screen closed. */
  achievement: Achievement | null
  onClose: () => void
}

/** The levels the achievement covers: all of them for a finished game, the cleared ones for a record. */
const reached = (achievement: Achievement) =>
  achievement.kind === 'hardcore-record' ? LEVELS.slice(0, achievement.levels) : LEVELS

/**
 * The screen for finishing the game or setting a hardcore record: the result,
 * every level in words and a button to share it, to challenge friends.
 */
export function GameCongratulations({ achievement, onClose }: GameCongratulationsProps) {
  const { t } = useTranslation()
  return (
    <Modal
      opened={achievement !== null}
      onClose={onClose}
      title={t('siteswapGame.congratulations', 'Congratulations')}
      centered
      // Above the full screen game (300) and below the confetti (500).
      zIndex={450}
    >
      {achievement && (
        <Stack>
          <Group wrap="nowrap" align="flex-start">
            <ThemeIcon size={48} radius="xl" color={achievedColor}>
              <MilestoneIcon size={28} />
            </ThemeIcon>
            <Stack gap={2}>
              <Text fw={700} size="lg">
                {achievement.kind === 'hardcore-record'
                  ? t('siteswapGame.aNewHardcoreRecord', 'A new hardcore record!')
                  : t('siteswapGame.youClearedTheGame', 'You cleared the game!')}
              </Text>
              <Text c="dimmed">{achievementTitle(achievement, LEVELS.length)}</Text>
            </Stack>
          </Group>
          <List size="sm" spacing={2}>
            {reached(achievement).map((level) => (
              <List.Item key={level.number}>{describeLevel(level)}</List.Item>
            ))}
          </List>
          <Group justify="space-between">
            <Group gap="xs">
              <ShareButton
                size={22}
                content={() => ({
                  title: t('siteswapGame.siteswapGame', 'Siteswap Game'),
                  text: shareText(achievement, reached(achievement)),
                  url: `${window.location.origin}/apps/game`,
                })}
              />
              <Text size="sm" c="dimmed">
                {t('siteswapGame.challengeAFriend', 'Challenge a friend')}
              </Text>
            </Group>
            <Button onClick={onClose}>{t('siteswapGame.keepPlaying', 'Keep playing')}</Button>
          </Group>
        </Stack>
      )}
    </Modal>
  )
}
