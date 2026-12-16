import '@mantine/charts/styles.layer.css'
import { LineChart } from '@mantine/charts'
import { Group, Paper, SegmentedControl, Stack, Table, Text } from '@mantine/core'
import { useState } from 'react'
import type { Goal, Metric, PracticeLog, TrickRate } from '../../api/types'
import { progressionColors } from '../../colors'
import { formatDuration, formatMetricValue } from '../../lib/duration'
import {
  dailyBests,
  goalLines,
  lastDays,
  PREDICTION_MIN_R2,
  predict,
  primaryMetric,
  progressionWindows,
  trend,
  TREND_MIN_DAYS,
  type ProgressionWindow,
} from '../../lib/progression'
import { useTranslation } from 'react-i18next'
import { entityName } from '../../lib/entityName'
import i18next from 'i18next'

interface TrickProgressionChartProps {
  /** The trick's logs, any order; the chart groups them by day. */
  logs: PracticeLog[]
  /** The rate that reads a timed run as catches and back (#203). */
  rate?: TrickRate
  /** The trick's goals: its "best" goals are drawn as lines, the open ones with the day the trend reaches them. */
  goals?: Goal[]
  /** Whether `logs` may be only the newest part of the history (the fetch hit its limit). */
  truncated?: boolean
  height?: number
}

/** A goal date further ahead than this is said under the chart but not drawn, so the days stay readable. */
const GOAL_ETA_CHART_DAYS = 90

const DAY_MS = 86_400_000

/** How a goal's predicted day sits with its deadline. */
const deadlineNote = (eta: Date, deadline: Date) =>
  eta.getTime() <= deadline.getTime()
    ? i18next.t('trick.beforeItsFormatDeadline', ', before its {{format}} deadline', {
        format: dateFormat.format(deadline),
      })
    : i18next.t('trick.afterItsFormatDeadline', ', after its {{format}} deadline', {
        format: dateFormat.format(deadline),
      })

/** "359 catches" or "1m 51s". */
const valueLabel = (metric: Metric, value: number) =>
  `${formatMetricValue(metric, Math.round(value))}${metric === 'catches' ? ' catches' : ''}`

const tickFormat = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' })
const dateFormat = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})
const dayFormat = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})

/**
 * A trick's progress over time (#276): the best run of each day it was
 * practised, the record those days add up to, and a dashed trend through
 * the chosen window (3 months, a year, or all of it) that runs on ahead
 * when it is rising clearly enough to predict from. The trick's "best"
 * goals are lines across it, each open one with the day the trend reaches
 * it. Catches and time are two readings of a run, so a trick
 * logged both ways can be read in either, through its rate. A table view
 * gives the same numbers without the chart.
 *
 * For one series over time without records or a trend (sign-ups per
 * week), use TimeBarChart.
 */
export function TrickProgressionChart({
  logs,
  rate,
  goals = [],
  truncated = false,
  height = 220,
}: TrickProgressionChartProps) {
  const { t } = useTranslation()
  const [view, setView] = useState<'chart' | 'table'>('chart')
  const [metric, setMetric] = useState<Metric>(() => primaryMetric(logs))
  const [windowValue, setWindowValue] = useState<ProgressionWindow>('90')
  const windowDays = progressionWindows.find((w) => w.value === windowValue)!.days
  const allDays = dailyBests(logs, metric, rate)
  // The record line still counts the days before the window.
  const days = lastDays(allDays, windowDays)
  // Whether the other metric has anything to show: both kinds logged, or
  // a rate that reads one as the other.
  const canSwitch = (['catches', 'duration'] as const).every(
    (m) => dailyBests(logs, m, rate).length > 0,
  )

  const fit = trend(allDays, windowDays)
  const showTrend = fit != null && fit.r2 >= PREDICTION_MIN_R2
  const prediction = predict(fit)
  const lines = goalLines(goals, metric, rate, fit, allDays.at(-1)?.record ?? null)
  const lastDay = days.at(-1)?.t.getTime() ?? 0
  const drawnEtas = lines
    .map((l) => l.eta)
    .filter((eta) => eta != null && eta.getTime() - lastDay <= GOAL_ETA_CHART_DAYS * DAY_MS)
  const rows: Record<string, number | null>[] = days.map((d) => ({
    t: d.t.getTime(),
    best: d.best,
    record: d.record,
    trend: showTrend && d.t >= fit.from ? fit.at(d.t.getTime()) : null,
  }))
  // The trend runs on to the prediction and to each goal it reaches soon enough.
  if (showTrend) {
    const ahead = [prediction?.t, ...drawnEtas]
      .filter((t) => t != null && t.getTime() > lastDay)
      .map((t) => t!.getTime())
    for (const t of [...new Set(ahead)].sort((a, b) => a - b))
      rows.push({ t, best: null, record: null, trend: fit.at(t) })
  }

  const format = (v: number) => valueLabel(metric, v)
  const tick = (v: number) => (metric === 'duration' ? formatDuration(v) : v.toLocaleString())

  return (
    <Stack gap={4}>
      <Group justify="space-between" gap="xs">
        <Group gap="xs">
          <SegmentedControl
            size="xs"
            aria-label={t('trick.lookBackOver', 'Look back over')}
            value={windowValue}
            onChange={(v) => setWindowValue(v as ProgressionWindow)}
            data={progressionWindows.map(({ value, label }) => ({ value, label }))}
          />
          {canSwitch ? (
            <SegmentedControl
              size="xs"
              aria-label={t('trick.readRunsAs', 'Read runs as')}
              value={metric}
              onChange={(v) => setMetric(v as Metric)}
              data={[
                { value: 'catches', label: t('shared.catchesLabel', 'Catches') },
                { value: 'duration', label: t('shared.time', 'Time') },
              ]}
            />
          ) : null}
        </Group>
        <SegmentedControl
          size="xs"
          aria-label={t('trick.showAs', 'Show as')}
          value={view}
          onChange={(v) => setView(v as 'chart' | 'table')}
          data={[
            { value: 'chart', label: t('shared.chart', 'Chart') },
            { value: 'table', label: t('shared.table', 'Table') },
          ]}
        />
      </Group>
      {days.length === 0 ? (
        <Text size="xs" c="dimmed">
          {t('trick.noRunsToChartYet', 'No {{entity}} to chart yet.', {
            entity: entityName('run', 0),
          })}
        </Text>
      ) : view === 'chart' ? (
        <LineChart
          h={height}
          data={rows}
          dataKey="t"
          withLegend
          legendProps={{ verticalAlign: 'bottom', height: 40 }}
          series={[
            {
              name: 'best',
              label: t('trick.bestOfTheDay', 'Best of the day'),
              color: progressionColors.day,
            },
            {
              name: 'record',
              label: t('shared.record', 'Record'),
              color: progressionColors.record,
              curveType: 'stepAfter',
            },
            ...(showTrend
              ? [
                  {
                    name: 'trend',
                    label: prediction ? 'Trend, ahead' : 'Trend',
                    color: progressionColors.trend,
                    curveType: 'linear' as const,
                    strokeDasharray: '5 4',
                  },
                ]
              : []),
          ]}
          curveType="linear"
          referenceLines={lines.map((l) => ({
            y: l.target,
            label: l.met
              ? t('trick.goalTargetMet', 'Goal {{target}}, met', { target: format(l.target) })
              : t('trick.goalTarget', 'Goal {{target}}', { target: format(l.target) }),
            labelPosition: 'insideTopRight',
            color: progressionColors.goal,
            strokeDasharray: '2 3',
            // A goal above every run still gets its line.
            ifOverflow: 'extendDomain',
          }))}
          referenceDots={lines
            .filter((l) => l.eta != null && drawnEtas.includes(l.eta))
            .map((l) => ({
              x: l.eta!.getTime(),
              y: l.target,
              color: progressionColors.goal,
            }))}
          lineProps={(s) => (s.name === 'best' ? {} : { dot: false, activeDot: false })}
          dotProps={{ r: 4 }}
          tickLine="none"
          gridAxis="x"
          xAxisProps={{
            type: 'number',
            scale: 'time',
            domain: ['dataMin', 'dataMax'],
            tickFormatter: (t: number) => tickFormat.format(t),
            minTickGap: 24,
            padding: { left: 8, right: 8 },
          }}
          yAxisProps={{
            tickFormatter: tick,
            width: 48,
            domain: [0, 'auto'],
            // Headroom over the top point, so the record line is not drawn on the frame.
            padding: { top: 12 },
          }}
          tooltipAnimationDuration={100}
          tooltipProps={{
            content: ({ label, payload }) => {
              if (typeof label !== 'number' || !payload?.length) return null
              const read = (name: string) => {
                const v = payload.find((p) => p.dataKey === name)?.value
                return typeof v === 'number' ? v : null
              }
              const best = read('best')
              const record = read('record')
              const ahead = read('trend')
              return (
                <Paper px="xs" py={4} shadow="sm" role="status">
                  <Text size="xs" c="dimmed">
                    {dayFormat.format(label)}
                  </Text>
                  {best != null ? (
                    <Text size="sm" fw={600}>
                      {t('shared.labelWithColon', '{{label}}:', {
                        label: t('shared.best', 'Best'),
                      })}{' '}
                      {format(best)}
                    </Text>
                  ) : null}
                  {record != null ? (
                    <Text size="xs">
                      {t('trick.record2', 'Record:')} {format(record)}
                    </Text>
                  ) : null}
                  {best == null && ahead != null ? (
                    <Text size="xs">
                      {t('trick.trendAbout', 'Trend: about')} {format(ahead)}
                    </Text>
                  ) : null}
                </Paper>
              )
            },
          }}
        />
      ) : (
        <Table.ScrollContainer minWidth={240} mah={height + 40}>
          <Table striped>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{t('trick.day', 'Day')}</Table.Th>
                <Table.Th ta="right">{t('shared.best', 'Best')}</Table.Th>
                <Table.Th ta="right">{t('shared.record', 'Record')}</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {[...days].reverse().map((d) => (
                <Table.Tr key={d.t.getTime()}>
                  <Table.Td>{dayFormat.format(d.t)}</Table.Td>
                  <Table.Td ta="right">{format(d.best)}</Table.Td>
                  <Table.Td ta="right">{format(d.record)}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      )}
      {lines.map((l) =>
        l.eta ? (
          <Text key={l.goal.id} size="xs">
            {t(
              l.goal.deadline ? 'goalProgressEstimateWithDeadline' : 'goalProgressEstimate',
              l.goal.deadline
                ? '{{goal}} {{target}}: about {{format}} at this rate{{deadline}}.'
                : '{{goal}} {{target}}: about {{format}} at this rate.',
              {
                goal: entityName('goal', 1, 'title'),
                target: format(l.target),
                format: dateFormat.format(l.eta),
                deadline: l.goal.deadline
                  ? deadlineNote(l.eta, new Date(l.goal.deadline))
                  : undefined,
              },
            )}
          </Text>
        ) : null,
      )}
      {truncated && windowDays > 90 ? (
        <Text size="xs" c="dimmed">
          {t(
            'trick.fromYourNewestLengthLogsOlderOnesAreLeft',
            'From your newest {{length}} logs; older ones are left out.',
            { length: logs.length },
          )}
        </Text>
      ) : null}
      {prediction ? (
        <Text size="xs">
          {t(
            'trick.dailyBestPrediction',
            'At this rate, a day’s best will be about {{best}} by {{date}}.',
            {
              best: format(prediction.value),
              date: tickFormat.format(prediction.t),
            },
          )}
        </Text>
      ) : showTrend && !fit.fitsRecent ? (
        <Text size="xs" c="dimmed">
          {t(
            'trick.yourRecentDaysHaveLeftThisWindowsTrend',
            "Your recent days have left this window's trend behind; a shorter window predicts from them.",
          )}
        </Text>
      ) : days.length > 0 && !showTrend ? (
        <Text size="xs" c="dimmed">
          {fit == null
            ? t(
                'trick.aTrendShowsFromTrendMinDaysOfPractice',
                'A trend shows from {{TREND_MIN_DAYS}} days of practice over two weeks.',
                { TREND_MIN_DAYS },
              )
            : t('trick.noClearTrendInTheRecentDaysYet', 'No clear trend in the recent days yet.')}
        </Text>
      ) : null}
    </Stack>
  )
}
