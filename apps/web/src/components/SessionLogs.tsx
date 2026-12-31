import { Anchor, Box, Group, Stack, Text, UnstyledButton, VisuallyHidden } from '@mantine/core'
import { Fragment, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import type { PracticeLog, Trick } from '../api/types'
import { runBarColors } from '../colors'
import { useTrickName } from '../hooks/useTrickName'
import { DropdownIcon, HideCardIcon } from '../icons'
import { formatLogValue, formatMetricValue } from '../lib/duration'
import { countOf } from '../lib/noun'
import { countedProp } from '../lib/props'
import { trickHref } from '../lib/routes'
import { listParts } from '../lib/translationText'
import { runsByTrick, type TrickRuns } from '../lib/trickRuns'
import { EntityActions } from './entity/EntityActions'
import { practiceLogModel } from './entity/models'
import { HandSideLabel } from './HandSide'
import { TrickPreview } from './TrickPreview'
import { UnsyncedMark } from './UnsyncedMark'

/** The room for the bars of a trick. */
const BARS_WIDTH = 72
const BARS_HEIGHT = 24
/** What the menu of a log and the arrow of a trick take. */
const ACTION_WIDTH = 28

/**
 * A session's logs, one line per trick: how many runs, the best, the mean
 * and a bar for each run, which shows whether they got better or worse.
 * The line opens to the runs themselves. A trick logged once is just that
 * log. A trick's own page lists its logs with LogsTable instead.
 */
export function SessionLogs({
  logs,
  tricks,
}: {
  /** In the order they were juggled. */
  logs: PracticeLog[]
  /** The tricks the logs may be for, by id. */
  tricks: Map<string, Trick>
}) {
  const groups = runsByTrick(logs, (log) => countedProp(log.prop, tricks.get(log.trickId)?.prop))
  return (
    <Stack gap={0}>
      {groups.map((runs) => (
        <Box
          key={runs.key}
          py={6}
          style={{ borderBottom: '1px solid var(--mantine-color-default-border)' }}
        >
          {runs.logs.length > 1 ? (
            <TrickLogs runs={runs} trick={tricks.get(runs.logs[0].trickId)} />
          ) : (
            <OnlyLog log={runs.logs[0]} trick={tricks.get(runs.logs[0].trickId)} />
          )}
        </Box>
      ))}
    </Stack>
  )
}

/** A trick's name, linking to its page, over a line about its logs. */
function TrickLine({ log, name, about }: { log: PracticeLog; name: string; about: ReactNode }) {
  return (
    <Stack gap={0} flex={1} miw={0}>
      <TrickPreview trickId={log.trickId}>
        <Anchor component={Link} to={trickHref(log.trickId)} size="sm" truncate>
          {name}
        </Anchor>
      </TrickPreview>
      <Text size="xs" c="dimmed">
        {about}
      </Text>
    </Stack>
  )
}

function OnlyLog({ log, trick }: { log: PracticeLog; trick?: Trick }) {
  const name = useTrickName(log, trick)
  return (
    <Group gap="sm" wrap="nowrap">
      <TrickLine log={log} name={name} about={timeOf(log)} />
      <LogValue log={log} />
      <LogActions log={log} name={name} />
    </Group>
  )
}

function TrickLogs({ runs, trick }: { runs: TrickRuns; trick?: Trick }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const { logs, metric, values, best, mean, total } = runs
  const name = useTrickName(logs[0], trick)
  const count = countOf('run', logs.length)
  const bestText = best === null ? null : `${t('common.best')} ${formatMetricValue(metric, best)}`
  const meanText = `${t('common.mean')} ${formatMetricValue(metric, mean)}`
  const Arrow = open ? HideCardIcon : DropdownIcon
  return (
    <>
      <Group gap="sm" wrap="nowrap">
        <TrickLine
          log={logs[0]}
          name={name}
          about={listParts([count, formatLogValue({ metric, maxValue: total })])}
        />
        <UnstyledButton onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          <VisuallyHidden>{`${name}: ${count}`}</VisuallyHidden>
          <Group gap="sm" wrap="nowrap">
            <RunBars values={values} best={best} />
            <Stack gap={0} miw={64} ta="right">
              <Text size="sm">{bestText}</Text>
              <Text size="xs" c="dimmed">
                {meanText}
              </Text>
            </Stack>
            <Group w={ACTION_WIDTH} justify="center" c="dimmed">
              <Arrow size={14} aria-hidden />
            </Group>
          </Group>
        </UnstyledButton>
      </Group>
      {open ? (
        <Box
          pt={4}
          pl="sm"
          style={{
            display: 'grid',
            gridTemplateColumns: 'auto minmax(40px, 240px) minmax(max-content, 1fr) auto',
            alignItems: 'center',
            columnGap: 'var(--mantine-spacing-sm)',
          }}
        >
          {logs.map((log, i) => (
            <Fragment key={log.id}>
              <Text size="xs" c="dimmed">
                {timeOf(log)}
              </Text>
              <RunBar value={values[i]} runs={runs} />
              <LogValue log={log} />
              <LogActions log={log} name={name} />
            </Fragment>
          ))}
        </Box>
      ) : null}
    </>
  )
}

const timeOf = (log: PracticeLog) => new Date(log.performedAt).toLocaleTimeString()

function LogValue({ log }: { log: PracticeLog }) {
  return (
    <Group gap={6} wrap="nowrap" miw={64} justify="flex-end">
      <Text size="sm" style={{ whiteSpace: 'nowrap' }}>
        {formatLogValue(log)}
      </Text>
      {log.side ? <HandSideLabel side={log.side} /> : null}
      <UnsyncedMark id={log.id} />
    </Group>
  )
}

/** Correct or delete one log. */
function LogActions({ log, name }: { log: PracticeLog; name: string }) {
  const { t } = useTranslation()
  return (
    <Group w={ACTION_WIDTH} justify="center">
      <EntityActions
        model={practiceLogModel}
        entity={log}
        label={t('practice.nameLog', { name })}
        compact
        deleteNote={() =>
          t('practice.log.nameLogValueLogged', {
            name,
            logValue: formatLogValue(log),
            val: timeOf(log),
          })
        }
      />
    </Group>
  )
}

/** A trick's runs as bars in the order they were juggled, the longest the full height. */
function RunBars({ values, best }: Pick<TrickRuns, 'values' | 'best'>) {
  const longest = longestOf(values)
  const step = Math.min(BARS_WIDTH / 6, BARS_WIDTH / values.length)
  const width = step > 3 ? step - 2 : step * 0.75
  const left = BARS_WIDTH - step * values.length
  return (
    <svg width={BARS_WIDTH} height={BARS_HEIGHT} aria-hidden style={{ flexShrink: 0 }}>
      {values.map((value, i) => {
        // The shortest run still gets a bar.
        const height = value === null ? 0 : Math.max(2, (value / longest) * BARS_HEIGHT)
        return (
          <rect
            key={i}
            x={left + i * step}
            y={BARS_HEIGHT - height}
            width={width}
            height={height}
            rx={Math.min(2, width / 2)}
            fill={value === best ? runBarColors.best : runBarColors.run}
          />
        )
      })}
    </svg>
  )
}

/** One run's bar, as long as its share of the longest. */
function RunBar({ value, runs }: { value: number | null; runs: TrickRuns }) {
  return (
    <Box
      aria-hidden
      h={6}
      w={`${((value ?? 0) / longestOf(runs.values)) * 100}%`}
      bg={value === runs.best ? runBarColors.best : runBarColors.run}
      style={{ borderRadius: 2 }}
    />
  )
}

const longestOf = (values: (number | null)[]) => Math.max(1, ...values.map((v) => v ?? 0))
