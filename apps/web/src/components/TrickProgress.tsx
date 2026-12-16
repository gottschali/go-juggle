import { Button, Collapse, Group, Paper, Stack, Text } from '@mantine/core'
import { PracticeLogIcon, ProgressionIcon } from '../icons'
import { useQuery } from '@tanstack/react-query'
import { lazy, useState } from 'react'
import { trickQueries } from '../api/tricks'
import { goalQueries } from '../api/goals'
import type { PracticeLog } from '../api/types'
import { sortGoals } from '../lib/goals'
import { LogsTable } from './PracticeLogTable'
import { HelpLink } from './HelpLink'
import { JugglingLoaderSuspense } from './JugglingLoader'
import { LogPracticeForm } from './LogPracticeForm'
import { accentColor, themeVar } from '../colors'
import { CreateGoalForm, GoalPresets, GoalRow, RecordGoals } from './TrickGoals'
import { TrickRateLine, TrickRecordCard } from './TrickRecords'
import { useTranslation } from 'react-i18next'
import { entityName } from '../lib/entityName'

// recharts is big, so the chart loads when it is first opened.
const TrickProgressionChart = lazy(() =>
  import('./charts/TrickProgressionChart').then((m) => ({ default: m.TrickProgressionChart })),
)

/** How many of a trick's logs to fetch: the history the progression chart draws. */
const LOG_HISTORY = 500

/** How many of a trick's logs show under its log form before "Show all". */
const RECENT_LOGS = 5

/** The newest few logs, under the form that adds them, with the rest a click away. */
function RecentLogs({ logs }: { logs: PracticeLog[] }) {
  const { t } = useTranslation()
  const [all, setAll] = useState(false)
  if (logs.length === 0) return null
  const shown = all ? logs : logs.slice(0, RECENT_LOGS)
  return (
    <Stack gap={2}>
      <LogsTable logs={shown} />
      {logs.length > RECENT_LOGS ? (
        <Button
          size="compact-xs"
          variant="subtle"
          onClick={() => setAll((a) => !a)}
          style={{ alignSelf: 'flex-start' }}
        >
          {all
            ? t('shared.showFewer', 'Show fewer')
            : t('trick.showAllLengthLogs', 'Show all {{length}} logs', { length: logs.length })}
        </Button>
      ) : null}
    </Stack>
  )
}

/** The current user's practice on one trick: quick log and its recent logs, records, and goals. */
export function TrickProgress({
  trickId,
  props,
  siteswap,
}: {
  trickId: string
  props?: number | null
  siteswap?: string | null
}) {
  const { t } = useTranslation()
  const statsQuery = useQuery(trickQueries.stats(trickId))
  // The record over every trick of the user's that shares this pattern,
  // shown beside the per-trick one. Only there when they keep more than
  // one trick for the pattern.
  const patternQuery = useQuery({
    ...trickQueries.pattern(trickId),
    enabled: Boolean(siteswap),
  })
  // The rate that reads one metric in the other: shown with the records
  // and used for the estimate behind each.
  const rateQuery = useQuery(trickQueries.rate(trickId))
  const goalsQuery = useQuery(goalQueries.forTrick(trickId))
  // Enough history for the progression chart and plateau check, not just the recent logs.
  const logsQuery = useQuery(trickQueries.logs(trickId, LOG_HISTORY))
  const [chartOpen, setChartOpen] = useState(false)

  const stats = statsQuery.data ?? []
  const logs = logsQuery.data ?? []

  return (
    <>
      {/* Tinted, to tell it apart from the goal form below, which takes
          the same kind of value. */}
      <Paper p="sm" radius="md" bg={themeVar(accentColor, 'light')} data-tour="log-practice">
        <Stack gap={4}>
          <Group gap={4}>
            <PracticeLogIcon size={16} aria-hidden />
            <Text size="sm" fw={500}>
              {t('shared.logPractice', 'Log practice')}
            </Text>
            <HelpLink
              topic="practice"
              label={t(
                'trick.whatALogIsHowSessionsGroupThemAndThe',
                'What a log is, how sessions group them, and the records they add up to',
              )}
            />
          </Group>
          <LogPracticeForm trickId={trickId} siteswap={siteswap ?? null} />
          <RecentLogs logs={logs} />
        </Stack>
      </Paper>

      <Stack gap={4}>
        <Group gap={4} justify="space-between" w={{ base: '100%', sm: 'fit-content' }}>
          <Text size="sm" fw={500}>
            {t('trick.records', 'Records')}
          </Text>
          {logs.length > 0 ? (
            <Group gap={2} wrap="nowrap">
              {rateQuery.data ? <TrickRateLine trickId={trickId} rate={rateQuery.data} /> : null}
              <Button
                size="compact-xs"
                variant={chartOpen ? 'light' : 'subtle'}
                leftSection={<ProgressionIcon size={12} />}
                onClick={() => setChartOpen((o) => !o)}
                aria-expanded={chartOpen}
              >
                {t('trick.progress', 'Progress')}
              </Button>
            </Group>
          ) : null}
        </Group>
        {stats.length === 0 ? (
          <Text size="xs" c="dimmed">
            {t('shared.noEntitiesYet', 'No {{entity}} yet.', { entity: entityName('log', 0) })}
          </Text>
        ) : (
          <TrickRecordCard
            stats={stats}
            logs={logs}
            pattern={patternQuery.data?.stats}
            patternTrickCount={patternQuery.data?.trickCount}
            rate={rateQuery.data}
          />
        )}
        <Collapse expanded={chartOpen}>
          {chartOpen ? (
            <JugglingLoaderSuspense message={t('trick.loadingChart', 'Loading chart...')}>
              <TrickProgressionChart
                logs={logs}
                rate={rateQuery.data}
                goals={goalsQuery.data}
                truncated={logs.length >= LOG_HISTORY}
              />
            </JugglingLoaderSuspense>
          ) : null}
        </Collapse>
      </Stack>

      <Stack gap={4} data-tour="goals">
        <Group gap={4}>
          <Text size="sm" fw={500}>
            {t('shared.goals', 'Goals')}
          </Text>
          <HelpLink
            topic="goals"
            label={t(
              'trick.goalsReadFromYourLogsAndGoalsYouTickOff',
              'Goals read from your logs, and goals you tick off yourself',
            )}
          />
        </Group>
        {sortGoals(goalsQuery.data ?? [], 'completion').map((g) => (
          <GoalRow key={g.id} goal={g} />
        ))}
        <GoalPresets
          trickId={trickId}
          props={props}
          goals={goalsQuery.data ?? []}
          stats={stats}
          rate={rateQuery.data}
        />
        {siteswap ? (
          <RecordGoals
            trickId={trickId}
            goals={goalsQuery.data ?? []}
            stats={stats}
            rate={rateQuery.data}
          />
        ) : null}
        <CreateGoalForm trickId={trickId} siteswap={siteswap ?? null} />
      </Stack>
    </>
  )
}
