import { Loader, Paper, SimpleGrid, Stack, Text } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import { type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { trickQueries } from '../../api/tricks'
import { statsQueries } from '../../api/stats'
import { listQueries } from '../../api/lists'
import { goalQueries } from '../../api/goals'
import { PracticeActivity } from '../../components/PracticeActivity'
import classes from '../ProfilePage.module.css'
import { useTranslation } from 'react-i18next'
import { entityName } from '../../lib/entityName'

/** A number with its label; with to, the whole tile links to where the number comes from. */
export function StatTile({
  label,
  value,
  detail,
  to,
}: {
  label: string
  value: ReactNode
  detail?: ReactNode
  to?: string
}) {
  const content = (
    <>
      <Text size="xs" c="dimmed" tt="uppercase" fw={600}>
        {label}
      </Text>
      <Text size="xl" fw={700} style={{ fontVariantNumeric: 'tabular-nums' }}>
        {value}
      </Text>
      {detail ? (
        <Text size="xs" c="dimmed">
          {detail}
        </Text>
      ) : null}
    </>
  )
  if (!to) {
    return (
      <Paper p="sm" radius="md">
        {content}
      </Paper>
    )
  }
  return (
    <Paper p="sm" radius="md" component={Link} to={to} className={classes.linkTile}>
      {content}
    </Paper>
  )
}

export function Overview() {
  const { t } = useTranslation()
  const summaryQuery = useQuery(statsQueries.summary())
  const tricksQuery = useQuery(trickQueries.library())
  const listsQuery = useQuery(listQueries.list())
  const goalsQuery = useQuery(goalQueries.list())
  const summary = summaryQuery.data
  const goals = goalsQuery.data ?? []
  // achieved also counts goals the logs reached, not only ones marked achieved.
  const achieved = goals.filter((g) => g.achieved).length
  const count = (n: number | undefined) => (n == null ? <Loader size="xs" /> : n)

  return (
    <Stack gap="md">
      <PracticeActivity />
      <SimpleGrid cols={{ base: 2, sm: 3 }} spacing="sm">
        <StatTile
          label={entityName('trick', 2, 'title')}
          value={count(tricksQuery.data?.length)}
          to="/apps/tricks"
        />
        <StatTile
          label={entityName('list', 2, 'title')}
          value={count(listsQuery.data?.filter((l) => l.owned).length)}
          to="/apps/lists"
        />
        <StatTile
          label={t('profile.entitiesAchieved', '{{entity}} achieved', {
            entity: entityName('goal', 2, 'title'),
          })}
          value={goalsQuery.data ? `${achieved} / ${goals.length}` : <Loader size="xs" />}
          to="/profile?tab=goals"
        />
        <StatTile
          label={t('profile.practiceEntities', 'Practice {{entity}}', {
            entity: entityName('log', 2, 'title'),
          })}
          value={count(summary?.totalLogs)}
          detail={
            summary?.tricksPracticed == null ? (
              <Loader size="xs" />
            ) : (
              t('profile.acrossEntityCount', 'Across {{count}} {{entity}}', {
                count: summary.tricksPracticed,
                entity: entityName('trick', summary.tricksPracticed),
              })
            )
          }
          to="/profile?tab=logs"
        />
      </SimpleGrid>
    </Stack>
  )
}
