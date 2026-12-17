import {
  ActionIcon,
  Box,
  Button,
  Group,
  NumberInput,
  Popover,
  SegmentedControl,
  Stack,
  Text,
  Tooltip,
} from '@mantine/core'
import { PlateauIcon, SettingsIcon } from '../icons'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { trickQueries } from '../api/tricks'
import { clearTrickRate, setTrickRate } from '../api/rate'
import type { Metric, MetricStats, PracticeLog, TrickRate } from '../api/types'
import { formatMetricValue } from '../lib/duration'
import {
  bestRun,
  defaultRate,
  estimateLabel,
  formatPerSecondRate,
  formatRate,
  hasRate,
  rateSourceLabel,
  rateWarning,
} from '../lib/rate'
import { dailyBests, plateau, primaryMetric } from '../lib/progression'
import { invalidateGoals } from '../lib/invalidate'
import { errorMessage } from '../api/auth'
import { dangerColor, plateauColor, warningTextColor } from '../colors'
import { StatusMark } from './StatusMark'
import { useTranslation } from 'react-i18next'

/**
 * A trick's catches-per-minute rate: what a duration and a catch count
 * convert into each other at (#203). Shown with where it comes from,
 * since a rate read off the user's own runs says more than the pattern's
 * default, and editable for the juggler who knows their own tempo.
 */
export function TrickRateLine({ trickId, rate }: { trickId: string; rate: TrickRate }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [editing, setEditing] = useState(false)
  // Typed per minute or per second, whichever the user thinks in; a
  // records site lists catches per second.
  const [unit, setUnit] = useState<'min' | 's'>('min')
  const [draft, setDraft] = useState<number | ''>('')
  const toDraft = (perMinute: number) =>
    unit === 'min' ? Math.round(perMinute) : Math.round((perMinute / 60) * 100) / 100
  const draftPerMinute = draft === '' ? null : unit === 'min' ? draft : draft * 60
  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: trickQueries.rate(trickId).queryKey })
    // Goal progress converts through the rate.
    invalidateGoals(queryClient)
  }
  const save = useMutation({
    mutationFn: () => setTrickRate(trickId, draftPerMinute!),
    // The error shows beside the editor, which keeps the draft.
    meta: { showsError: true },
    onSuccess: () => {
      setEditing(false)
      invalidate()
    },
  })
  const reset = useMutation({ mutationFn: () => clearTrickRate(trickId), onSuccess: invalidate })
  const fallback = defaultRate(rate)
  const warning = draftPerMinute != null ? rateWarning(draftPerMinute, rate) : null

  return (
    <Popover opened={editing} onChange={setEditing} position="bottom-start" trapFocus>
      <Popover.Target>
        <Tooltip
          label={
            rate.manual != null
              ? t('trick.changeYourRate', 'Change your rate')
              : t('trick.setYourOwnRate', 'Set your own rate')
          }
        >
          <ActionIcon
            size="sm"
            aria-label={t('trick.setYourCatchesPerMinuteRate', 'Set your catches per minute rate')}
            onClick={() => {
              setDraft(rate.catchesPerMinute != null ? toDraft(rate.catchesPerMinute) : '')
              setEditing((open) => !open)
            }}
          >
            <SettingsIcon size={14} />
          </ActionIcon>
        </Tooltip>
      </Popover.Target>
      <Popover.Dropdown>
        <Stack gap="xs" w={300}>
          <Text size="xs" c="dimmed">
            {rate.catchesPerMinute != null
              ? t(
                  'trick.catchesPerMinuteFromRateSourceLabelA',
                  '{{catchesPerMinute}}, from {{rateSourceLabel}}. A minute of this trick is about {{catchesPerMinute2}} catches ({{catchesPerMinute3}}). Runs under {{minSeconds}}s are too short to convert.',
                  {
                    catchesPerMinute: formatRate(rate.catchesPerMinute),
                    rateSourceLabel: rateSourceLabel(rate),
                    catchesPerMinute2: Math.round(rate.catchesPerMinute),
                    catchesPerMinute3: formatPerSecondRate(rate.catchesPerMinute),
                    minSeconds: rate.minSeconds,
                  },
                )
              : t(
                  'trick.noRateToConvertCatchesAndTimeWithYet',
                  'No rate to convert catches and time with yet',
                )}
          </Text>
          <Group gap="xs" align="flex-end" wrap="nowrap">
            <NumberInput
              size="xs"
              label={t('trick.yourRate', 'Your rate')}
              description={t('trick.yourOwnTempoForThisTrick', 'Your own tempo for this trick')}
              value={draft}
              onChange={(v) => setDraft(typeof v === 'number' ? v : '')}
              min={unit === 'min' ? 10 : 0.17}
              max={unit === 'min' ? 1200 : 20}
              decimalScale={unit === 'min' ? 0 : 2}
              flex={1}
            />
            <SegmentedControl
              size="xs"
              aria-label={t('trick.catchesPer', 'Catches per')}
              value={unit}
              onChange={(u) => {
                const next = u as 'min' | 's'
                if (draft !== '')
                  setDraft(
                    next === 'min' ? Math.round(draft * 60) : Math.round((draft / 60) * 100) / 100,
                  )
                setUnit(next)
              }}
              data={[
                { value: 'min', label: '/min' },
                { value: 's', label: '/s' },
              ]}
            />
          </Group>
          {warning ? (
            <Text size="xs" c={warningTextColor}>
              {warning}
            </Text>
          ) : null}
          {rate.runs != null ? (
            <Group gap={4} wrap="nowrap">
              <Text size="xs" c="dimmed">
                {t('shared.yourCountTimedRunsShowVal', {
                  defaultValue_one: 'Your timed run shows {{val}}',
                  defaultValue_other: 'Your {{count}} timed runs show {{val}}',
                  count: rate.runsMeasured,
                  val: unit === 'min' ? formatRate(rate.runs) : formatPerSecondRate(rate.runs),
                })}
              </Text>
              <Button
                size="compact-xs"
                variant="subtle"
                onClick={() => setDraft(toDraft(rate.runs!))}
              >
                {t('trick.useIt', 'Use it')}
              </Button>
            </Group>
          ) : null}
          <Group gap={6}>
            <Button
              size="compact-xs"
              onClick={() => save.mutate()}
              loading={save.isPending}
              disabled={draftPerMinute == null}
            >
              {t('common:save', 'Save')}
            </Button>
            {rate.manual != null && fallback != null ? (
              <Tooltip
                label={t(
                  'trick.dropYourOwnRateAndGoBackToTheOneFrom',
                  'Drop your own rate and go back to the one {{from}} gives',
                  { from: fallback.from },
                )}
              >
                <Button
                  size="compact-xs"
                  variant="subtle"
                  onClick={() => {
                    reset.mutate()
                    setEditing(false)
                  }}
                  loading={reset.isPending}
                >
                  {t('trick.useTheDefaultVal', 'Use the default ({{val}})', {
                    val:
                      unit === 'min'
                        ? formatRate(fallback.perMinute)
                        : formatPerSecondRate(fallback.perMinute),
                  })}
                </Button>
              </Tooltip>
            ) : rate.manual != null ? (
              <Button
                size="compact-xs"
                variant="subtle"
                onClick={() => {
                  reset.mutate()
                  setEditing(false)
                }}
                loading={reset.isPending}
              >
                {t('trick.clearNoRateThen', 'Clear (no rate then)')}
              </Button>
            ) : null}
          </Group>
          {save.isError ? (
            <Text size="xs" c={dangerColor}>
              {errorMessage(save.error)}
            </Text>
          ) : null}
        </Stack>
      </Popover.Dropdown>
    </Popover>
  )
}

/** "359 catches" or "1m 51s": a record value with what it measures. */
const recordValue = (metric: Metric, value: number, decimals = 0) =>
  `${formatMetricValue(metric, value, decimals)}${metric === 'catches' ? ' catches' : ''}`

/**
 * One reading per metric the trick has logs in, side by side: "127.3
 * catches · 44s". Means and totals stay apart, since a run logged both
 * ways is in both and adding them up would count it twice.
 */
function perMetric(stats: MetricStats[], read: (s: MetricStats) => string | null) {
  return stats
    .map(read)
    .filter((v) => v != null)
    .join(' · ')
}

/**
 * A trick's records as one card: catches and time are two readings of a
 * run (#203), so the best is the longer run on the rate's scale, with its
 * reading in the other metric beside it.
 */
export function TrickRecordCard({
  stats,
  logs,
  pattern,
  patternTrickCount,
  rate,
}: {
  stats: MetricStats[]
  logs: PracticeLog[]
  pattern?: MetricStats[]
  patternTrickCount?: number
  rate?: TrickRate
}) {
  const { t } = useTranslation()
  const day = (at: string | null) => (at ? `, ${new Date(at).toLocaleDateString()}` : '')
  // The best with the day it was set: "359 catches (~ 1m 53s), 22/10/2026".
  const bestLabel = (records: MetricStats[]) => {
    const best = bestRun(records, rate)
    if (best == null) {
      // No rate to compare them by: both bests, as measured.
      return perMetric(records, (s) =>
        s.best != null ? `${recordValue(s.metric, s.best)}${day(s.bestAt)}` : null,
      )
    }
    const estimate = estimateLabel(best.metric, best.value, rate)
    const at = records.find((s) => s.metric === best.metric)?.bestAt ?? null
    return `${recordValue(best.metric, best.value)}${estimate ? ` (${estimate})` : ''}${day(at)}`
  }
  const lastPracticed = stats
    .map((s) => s.lastPracticedAt)
    .filter((at) => at != null)
    .sort()
    .at(-1)
  return (
    <Stack
      gap={2}
      p="xs"
      w={{ base: '100%', sm: 'fit-content' }}
      miw={{ sm: 260 }}
      style={{ border: '1px solid var(--mantine-color-default-border)', borderRadius: 4 }}
    >
      {hasRate(rate) && bestRun(stats, rate) != null && stats.length > 1 ? (
        <Tooltip
          label={t(
            'trick.theLongerOfYourBestCountAndBestTime',
            'The longer of your best count and best time, compared at {{catchesPerMinute}}, {{rateSourceLabel}}',
            {
              catchesPerMinute: formatRate(rate.catchesPerMinute),
              rateSourceLabel: rateSourceLabel(rate),
            },
          )}
        >
          <Text size="xs">
            {t('shared.labelWithColon', '{{label}}:', { label: t('shared.best', 'Best') })}{' '}
            {bestLabel(stats)}
          </Text>
        </Tooltip>
      ) : (
        <Text size="xs">
          {t('shared.labelWithColon', '{{label}}:', { label: t('shared.best', 'Best') })}{' '}
          {bestLabel(stats) || 'n/a'}
        </Text>
      )}
      <Tooltip
        label={t(
          'trick.theMiddleOfYourLast10LogsWhereYouAreNow',
          'The middle of your last 10 logs: where you are now, which one fluke or dropped start barely moves',
        )}
      >
        <Text size="xs">
          {t('trick.recent', 'Recent:')}{' '}
          {perMetric(stats, (s) =>
            s.recentMedian != null ? recordValue(s.metric, s.recentMedian) : null,
          ) || 'n/a'}
        </Text>
      </Tooltip>
      <Text size="xs">
        {t('shared.labelWithColon', '{{label}}:', { label: t('shared.total', 'Total') })}{' '}
        {perMetric(stats, (s) =>
          s.totalValue != null ? recordValue(s.metric, s.totalValue) : null,
        ) ||
          t('trick.reduceLogs', '{{reduce}} logs', {
            reduce: stats.reduce((n, s) => n + s.totalAttempts, 0),
          })}
      </Text>
      {stats.some((s) => s.longestRun != null) ? (
        <Text size="xs">
          {t('trick.longestRun', 'Longest run:')}{' '}
          {perMetric(stats, (s) =>
            s.longestRun != null ? recordValue(s.metric, s.longestRun) : null,
          )}
        </Text>
      ) : null}
      {pattern?.some((p) => p.best != null) && patternTrickCount ? (
        <Tooltip
          label={t(
            'trick.bestOverAllPatternTrickCountOfYourTricks',
            'Best over all {{patternTrickCount}} of your tricks for this pattern',
            { patternTrickCount },
          )}
        >
          <Text size="xs" c="dimmed">
            {t('trick.patternBest', 'Pattern best:')} {bestLabel(pattern)}
          </Text>
        </Tooltip>
      ) : null}
      <Text size="xs" c="dimmed">
        {t('trick.lastPracticed2', 'Last practiced:')}{' '}
        {lastPracticed ? new Date(lastPracticed).toLocaleDateString() : t('shared.never', 'never')}
      </Text>
      <PlateauMark logs={logs} rate={rate} />
    </Stack>
  )
}

/**
 * A flag on a trick whose record has stood for weeks of practice without
 * the days climbing towards it (#276): a cue to practise it differently.
 */
function PlateauMark({ logs, rate }: { logs: PracticeLog[]; rate?: TrickRate }) {
  const { t } = useTranslation()
  const metric = primaryMetric(logs)
  const flat = plateau(dailyBests(logs, metric, rate))
  if (!flat) return null
  return (
    <Box style={{ alignSelf: 'flex-start' }} mt={4}>
      <StatusMark
        icon={PlateauIcon}
        color={plateauColor}
        tooltip={t(
          'trick.yourRecordOfRecordValueHasStoodSinceOver',
          'Your record of {{recordValue}} has stood since {{since}}, over {{daysPractised}} days of practice. Time to change how you practise it: shorter runs at a higher bar, a variation, or a break.',
          {
            recordValue: recordValue(metric, flat.record),
            since: flat.since.toLocaleDateString(),
            daysPractised: flat.daysPractised,
          },
        )}
      >
        {t('trick.plateau', 'Plateau')}
      </StatusMark>
    </Box>
  )
}
