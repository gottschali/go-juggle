import '@mantine/charts/styles.layer.css'
import { LineChart } from '@mantine/charts'
import { Group, Paper, SegmentedControl, Stack, Table, Text } from '@mantine/core'
import { useState } from 'react'
import { DefaultZIndexes, useXAxisScale, useYAxisScale, ZIndexLayer } from 'recharts'
import type { Goal, Metric, PracticeLog, TrickRate } from '../../api/types'
import { progressionColors, themeVar } from '../../colors'
import { formatDuration, formatMetricValue } from '../../lib/duration'
import {
  dailyBests,
  dayRuns,
  goalLines,
  lastDays,
  PREDICTION_MIN_R2,
  predict,
  primaryMetric,
  progressionWindows,
  trend,
  TREND_MIN_DAYS,
  type DayRun,
  type ProgressionWindow,
} from '../../lib/progression'
import { useTranslation } from 'react-i18next'
import { noun } from '../../lib/noun'
import { withColon } from '../../lib/translationText'
import { dateTickFormat } from './dateTicks'
import { lazyDateFormat } from '../../lib/dateFormat'

interface TrickProgressionChartProps {
  /** The trick's logs, any order; the chart groups them by day. */
  logs: PracticeLog[]
  /** The rate that reads a timed run as catches and back. */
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

/** The estimate's key: how the predicted day sits with the goal's deadline. */
const estimateKey = (eta: Date, deadline: string | null | undefined) =>
  !deadline
    ? 'tricks.progressionChart.estimate'
    : eta.getTime() <= new Date(deadline).getTime()
      ? 'tricks.progressionChart.estimateBeforeDeadline'
      : 'tricks.progressionChart.estimateAfterDeadline'

/** "359 catches" or "1m 51s". */
const valueLabel = (metric: Metric, value: number) =>
  `${formatMetricValue(metric, Math.round(value))}${metric === 'catches' ? ' catches' : ''}`

const dateFormat = lazyDateFormat({
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})
const dayFormat = lazyDateFormat({
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})

/** A day's runs as faint dots behind the lines, which show whether its best was luck. */
function RunDots({ runs }: { runs: DayRun[] }) {
  const x = useXAxisScale()
  const y = useYAxisScale()
  if (!x || !y) return null
  return (
    <ZIndexLayer zIndex={DefaultZIndexes.area}>
      <g aria-hidden fill={themeVar(progressionColors.run)} fillOpacity={0.55}>
        {runs.map((run, i) => (
          <circle key={i} cx={x(run.t)} cy={y(run.value)} r={3} />
        ))}
      </g>
    </ZIndexLayer>
  )
}

/**
 * A trick's progress over time: the best run of each day it was
 * practised, every run of those days behind it, the record those days add up to, and a dashed trend through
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
  const runs = dayRuns(logs, metric, rate).filter((r) => r.t >= (days[0]?.t.getTime() ?? 0))
  // With one run a day, the bests are all there is.
  const showRuns = runs.length > days.length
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

  // The axis runs over the rows, so their years decide whether a tick shows one.
  const tickFormat = dateTickFormat(rows.map((r) => r.t!))
  const format = (v: number) => valueLabel(metric, v)
  const tick = (v: number) => (metric === 'duration' ? formatDuration(v) : v.toLocaleString())

  return (
    <Stack gap={4}>
      <Group justify="space-between" gap="xs">
        <Group gap="xs">
          <SegmentedControl
            size="xs"
            aria-label={t('tricks.progressionChart.lookBack')}
            value={windowValue}
            onChange={(v) => setWindowValue(v as ProgressionWindow)}
            data={progressionWindows.map(({ value, label }) => ({ value, label }))}
          />
          {canSwitch ? (
            <SegmentedControl
              size="xs"
              aria-label={t('tricks.progressionChart.readRuns')}
              value={metric}
              onChange={(v) => setMetric(v as Metric)}
              data={[
                { value: 'catches', label: t('common.catches') },
                { value: 'duration', label: t('common.time') },
              ]}
            />
          ) : null}
        </Group>
        <SegmentedControl
          size="xs"
          aria-label={t('tricks.progressionChart.show')}
          value={view}
          onChange={(v) => setView(v as 'chart' | 'table')}
          data={[
            { value: 'chart', label: t('common.chart') },
            { value: 'table', label: t('common.table') },
          ]}
        />
      </Group>
      {days.length === 0 ? (
        <Text size="xs" c="dimmed">
          {t('tricks.progressionChart.noEntityChart', {
            entity: noun('run', 0),
          })}
        </Text>
      ) : view === 'chart' ? (
        <LineChart
          h={height}
          data={rows}
          dataKey="t"
          withLegend
          // Without a height: on a phone it takes two lines.
          legendProps={{ verticalAlign: 'bottom' }}
          series={[
            {
              name: 'best',
              label: t('tricks.progressionChart.bestDay'),
              color: progressionColors.day,
            },
            {
              name: 'record',
              label: noun('record', 1, 'title'),
              color: progressionColors.record,
              curveType: 'stepAfter',
            },
            // Has no line of its own: this names the dots in the legend.
            ...(showRuns
              ? [{ name: 'run', label: noun('run', 2, 'title'), color: progressionColors.run }]
              : []),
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
              ? t('tricks.progressionChart.goalTargetMet', { target: format(l.target) })
              : t('tricks.progressionChart.goalTarget', { target: format(l.target) }),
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
                      {t('common.label', {
                        label: t('common.best'),
                      })}{' '}
                      {format(best)}
                    </Text>
                  ) : null}
                  {record != null ? (
                    <Text size="xs">
                      {withColon(noun('record', 1, 'title'))} {format(record)}
                    </Text>
                  ) : null}
                  {best == null && ahead != null ? (
                    <Text size="xs">
                      {t('tricks.progressionChart.trend')} {format(ahead)}
                    </Text>
                  ) : null}
                </Paper>
              )
            },
          }}
        >
          {showRuns ? <RunDots runs={runs} /> : null}
        </LineChart>
      ) : (
        <Table.ScrollContainer minWidth={240} mah={height + 40}>
          <Table striped>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{noun('day', 1, 'title')}</Table.Th>
                <Table.Th ta="right">{t('common.best')}</Table.Th>
                <Table.Th ta="right">{noun('record', 1, 'title')}</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {days.toReversed().map((d) => (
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
            {t(estimateKey(l.eta, l.goal.deadline), {
              goal: noun('goal', 1, 'title'),
              target: format(l.target),
              eta: dateFormat.format(l.eta),
              deadline: l.goal.deadline ? dateFormat.format(new Date(l.goal.deadline)) : '',
            })}
          </Text>
        ) : null,
      )}
      {truncated && windowDays > 90 ? (
        <Text size="xs" c="dimmed">
          {t('tricks.progressionChart.newestLengthLogs', { length: logs.length })}
        </Text>
      ) : null}
      {prediction ? (
        <Text size="xs">
          {t('tricks.progressionChart.rateDaysBest', {
            best: format(prediction.value),
            date: dateTickFormat([...rows.map((r) => r.t!), prediction.t.getTime()]).format(
              prediction.t,
            ),
          })}
        </Text>
      ) : showTrend && !fit.fitsRecent ? (
        <Text size="xs" c="dimmed">
          {t('tricks.progressionChart.recentDaysLeft')}
        </Text>
      ) : days.length > 0 && !showTrend ? (
        <Text size="xs" c="dimmed">
          {fit == null
            ? t('tricks.progressionChart.trendShowsMIN', { TREND_MIN_DAYS })
            : t('tricks.progressionChart.noClearTrend')}
        </Text>
      ) : null}
    </Stack>
  )
}
