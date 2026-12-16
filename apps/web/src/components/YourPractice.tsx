import { Anchor, Button, Group, Paper, Progress, Stack, Text, Title } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { goalQueries } from '../api/goals'
import { openGoalColor } from '../colors'
import { GoalIcon, PracticeLogIcon, TrickListsIcon } from '../icons'
import { goalSummary, sortGoals } from '../lib/goals'
import { trickHref } from '../lib/routes'
import { MilestoneMark } from './MilestoneMark'
import { PracticeActivity } from './PracticeActivity'
import { useTranslation } from 'react-i18next'

/** How many open goals the home page shows, closest to done first. */
const CLOSEST_GOALS = 3

/** The open goals nearest to done, to pick what to practice next. */
function ClosestGoals() {
  const { t } = useTranslation()
  const goalsQuery = useQuery(goalQueries.list())
  const open = sortGoals(goalsQuery.data ?? [], 'progress')
    .filter((g) => !g.achieved)
    .slice(0, CLOSEST_GOALS)
  if (open.length === 0) return null
  return (
    <Paper p="md" radius="md">
      <Stack gap="xs">
        <Group justify="space-between">
          <Group gap={6}>
            <GoalIcon size={16} />
            <Text fw={500}>{t('logs.closestGoals', 'Closest goals')}</Text>
          </Group>
          <Anchor component={Link} to="/profile?tab=goals" size="xs">
            {t('logs.allGoals', 'All goals')}
          </Anchor>
        </Group>
        {open.map((g) => (
          <Stack key={g.id} gap={2}>
            <Group justify="space-between" wrap="nowrap">
              <Group gap={4} wrap="nowrap" miw={0}>
                {g.milestone ? <MilestoneMark /> : null}
                <Text size="sm" fw={g.milestone ? 700 : undefined} truncate>
                  <Anchor component={Link} to={trickHref(g.trickId)} inherit>
                    {g.trick.name ?? g.trick.siteswap ?? t('shared.trick', 'Trick')}
                  </Anchor>{' '}
                  <Text span c="dimmed" inherit>
                    {goalSummary(g)}
                  </Text>
                </Text>
              </Group>
              <Text size="xs" c="dimmed">
                {Math.round(g.progress * 100)}%
              </Text>
            </Group>
            <Progress value={g.progress * 100} size="xs" color={openGoalColor} />
          </Stack>
        ))}
      </Stack>
    </Paper>
  )
}

/**
 * The signed-in user's practice, first thing on their home page: the
 * streak and activity calendar, the goals closest to done, and the way to
 * log. Needs a session; signed out, the landing page shows a preview instead.
 */
export function YourPractice() {
  const { t } = useTranslation()
  return (
    <Stack gap="sm">
      <Group justify="space-between">
        <Title order={3}>{t('logs.yourPractice', 'Your practice')}</Title>
        <Group gap="xs">
          <Button
            component={Link}
            to="/apps/practice-log"
            size="xs"
            leftSection={<PracticeLogIcon size={14} />}
          >
            {t('shared.logPractice', 'Log practice')}
          </Button>
          <Button
            component={Link}
            to="/apps/lists"
            size="xs"
            variant="light"
            leftSection={<TrickListsIcon size={14} />}
          >
            {t('shared.trickLists', 'Trick lists')}
          </Button>
        </Group>
      </Group>
      <PracticeActivity />
      <ClosestGoals />
    </Stack>
  )
}
