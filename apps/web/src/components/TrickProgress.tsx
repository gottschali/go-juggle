import { Button, Collapse, Group, Paper, Stack, Text } from '@mantine/core'
import { PracticeLogIcon, ProgressionIcon } from '../icons'
import { propIcons } from '../iconSets'
import { useQuery } from '@tanstack/react-query'
import { lazy, useState } from 'react'
import { trickQueries } from '../api/tricks'
import { goalQueries } from '../api/goals'
import type { PracticeLog } from '../api/types'
import { countedProp, propLabels, type PropKind } from '../lib/props'
import { sortGoals } from '../lib/goals'
import { LogsTable } from './PracticeLogTable'
import { HelpLink } from './HelpLink'
import { JugglingLoaderSuspense } from './JugglingLoader'
import { LogPracticeForm } from './LogPracticeForm'
import { accentColor, themeVar } from '../colors'
import { CreateGoalForm, GoalPresets, GoalRow, RecordGoals } from './TrickGoals'
import { TrickRateLine, TrickRecordCard } from './TrickRecords'
import { useTranslation } from 'react-i18next'
import { noun } from '../lib/noun'
import { loadingText, lowercaseFirst } from '../lib/translationText'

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
            ? t('common.showFewer')
            : t('tricks.progress.showLengthLogs', { length: logs.length })}
        </Button>
      ) : null}
    </Stack>
  )
}

/** The current user's practice on one trick: quick log and its recent logs, records, and goals. */
export function TrickProgress({
  trickId,
  listProp,
  props,
  siteswap,
}: {
  trickId: string
  /** The prop of the list the trick was opened from, when the trick is done with anything. */
  listProp?: PropKind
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

  const trickProp = useQuery(trickQueries.detail(trickId)).data?.prop ?? null
  const allLogs = logsQuery.data ?? []
  // The prop changes the record (doc/adr/0014), so the page shows one
  // prop's at a time: the one picked in the log form, until then that of
  // the list it was opened from, the newest log's, else the trick's.
  // undefined is nothing picked yet.
  const [picked, setPicked] = useState<PropKind | null | undefined>(listProp)
  const prop =
    picked !== undefined ? picked : allLogs[0] ? countedProp(allLogs[0].prop, trickProp) : trickProp
  const allStats = statsQuery.data ?? []
  const stats = allStats.filter((s) => (s.prop ?? null) === prop)
  const logs = allLogs.filter((l) => countedProp(l.prop, trickProp) === prop)
  // The other props this trick was logged with, a click away.
  const otherProps = [...new Set(allStats.map((s) => s.prop ?? null))].filter((p) => p !== prop)
  // Goals set here count the shown prop only once the trick is logged
  // with more than one; until then a goal counts every log.
  const goalProp = otherProps.length > 0 ? prop : null

  return (
    <>
      {/* Tinted, to tell it apart from the goal form below, which takes
          the same kind of value. */}
      <Paper p="sm" radius="md" bg={themeVar(accentColor, 'light')} data-tour="log-practice">
        <Stack gap={4}>
          <Group gap={4}>
            <PracticeLogIcon size={16} aria-hidden />
            <Text size="sm" fw={500}>
              {t('common.logPractice')}
            </Text>
            <HelpLink topic="practice" label={t('tricks.progress.whatLogHow')} />
          </Group>
          <LogPracticeForm
            trickId={trickId}
            siteswap={siteswap ?? null}
            prop={prop}
            onPropChange={setPicked}
          />
          <RecentLogs logs={allLogs} />
        </Stack>
      </Paper>

      <Stack gap={4}>
        <Group gap={4} justify="space-between" w={{ base: '100%', sm: 'fit-content' }}>
          <Group gap={6} wrap="nowrap">
            <Text size="sm" fw={500}>
              {noun('record', 2, 'title')}
            </Text>
            {otherProps.length > 0 ? <PropName prop={prop} size="sm" fw={500} after /> : null}
          </Group>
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
                {t('tricks.progress.progress')}
              </Button>
            </Group>
          ) : null}
        </Group>
        {otherProps.length > 0 ? (
          <Group gap={4}>
            <Text size="xs" c="dimmed">
              {t('tricks.progress.alsoLoggedWith')}
            </Text>
            {otherProps.map((other) => (
              <Button
                key={other ?? 'none'}
                size="compact-xs"
                variant="subtle"
                onClick={() => setPicked(other)}
              >
                <PropName prop={other} size="xs" />
              </Button>
            ))}
          </Group>
        ) : null}
        {stats.length === 0 ? (
          <Text size="xs" c="dimmed">
            {t('common.noEntityYet', { entity: noun('log', 0) })}
          </Text>
        ) : (
          <TrickRecordCard
            stats={stats}
            logs={logs}
            pattern={patternQuery.data?.stats.filter((s) => (s.prop ?? null) === prop)}
            patternTrickCount={patternQuery.data?.trickCount}
            rate={rateQuery.data}
          />
        )}
        <Collapse expanded={chartOpen}>
          {chartOpen ? (
            <JugglingLoaderSuspense message={loadingText(lowercaseFirst(t('common.chart')))}>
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
            {noun('goal', 2, 'title')}
          </Text>
          <HelpLink topic="goals" label={t('tricks.progress.goalsReadLogs')} />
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
          prop={goalProp}
        />
        {siteswap ? (
          <RecordGoals
            trickId={trickId}
            goals={goalsQuery.data ?? []}
            stats={stats}
            rate={rateQuery.data}
            prop={goalProp}
            shownProp={prop}
          />
        ) : null}
        <CreateGoalForm trickId={trickId} siteswap={siteswap ?? null} prop={goalProp} />
      </Stack>
    </>
  )
}

/** A prop with its icon, or that the logs named none. */
function PropName({
  prop,
  size,
  fw,
  after,
}: {
  prop: PropKind | null
  size: 'xs' | 'sm'
  fw?: number
  /** After other text: no prop, without an icon to set it apart, takes a dot. */
  after?: boolean
}) {
  const { t } = useTranslation()
  const Icon = prop ? propIcons[prop] : null
  return (
    <Group component="span" gap={4} wrap="nowrap">
      {Icon ? <Icon size={size === 'sm' ? 16 : 14} aria-hidden /> : null}
      <Text component="span" size={size} fw={fw}>
        {prop ? propLabels[prop] : `${after ? '· ' : ''}${t('tricks.progress.noProp')}`}
      </Text>
    </Group>
  )
}
