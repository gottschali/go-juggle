import {
  ActionIcon,
  Button,
  Group,
  Modal,
  NumberInput,
  Progress,
  Stack,
  Text,
  Tooltip,
  VisuallyHidden,
} from '@mantine/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { logPractice, practiceQueries } from '../api/practice'
import { planQueries } from '../api/plans'
import { trickLabel, trickQueries } from '../api/tricks'
import type { Metric, PlanEntry } from '../api/types'
import { accentColor, achievedColor, dangerColor, neutralColor, recordingColor } from '../colors'
import { useDurationTimerSettings, useRunTimer } from '../hooks/useRunTimer'
import { NextIcon, PlayIcon, PreviousIcon, RemoveIcon, SettingsIcon, StopIcon } from '../icons'
import { entryProgress, entryShare } from '../lib/bar'
import { formatClock, formatDuration } from '../lib/duration'
import { useSwipe } from '../hooks/useSwipe'
import { meetsMinimum } from '../lib/durationTimer'
import { isOneSided, type HandSide } from '../lib/handSide'
import { invalidatePracticeData } from '../lib/invalidate'
import { entryMet } from '../lib/plan'
import { uuidv7 } from '../lib/uuid'
import { TimerSettingsFields } from './DurationTimer'
import { HandSidePicker } from './HandSide'
import { TrickPicker } from './TrickPicker'
import classes from './ZenMode.module.css'
import { errorMessage } from '../api/auth'
import { useTranslation } from 'react-i18next'

/**
 * Keeps the screen on while mounted: a phone propped up against a wall
 * should not go dark in the middle of a run. A tab that was hidden loses
 * its lock, so it is asked for again on coming back.
 */
function useScreenWakeLock() {
  useEffect(() => {
    if (!('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    let done = false
    const request = () => {
      if (document.visibilityState !== 'visible') return
      navigator.wakeLock
        .request('screen')
        .then((l) => {
          if (done) return l.release()
          lock = l
        })
        // Refused (low battery, a browser setting): the screen just sleeps as usual.
        .catch(() => {})
    }
    request()
    document.addEventListener('visibilitychange', request)
    return () => {
      done = true
      document.removeEventListener('visibilitychange', request)
      lock?.release().catch(() => {})
    }
  }, [])
}

/** Where the session stands against the current entry's bar, as a line and a bar. */
function EntryProgress({ entry }: { entry: PlanEntry }) {
  const { t } = useTranslation()
  const label = entryProgress(entry)
  if (!entry.bar || label === null) return null
  const met = entryMet(entry)
  return (
    <Stack
      gap={4}
      w={200}
      mx="auto"
      aria-label={t('ui.progressAgainstTheBar', 'Progress against the bar')}
    >
      <Text size="sm" ta="center" c={met ? achievedColor : 'dimmed'}>
        {label}
      </Text>
      <Progress
        value={(entryShare(entry) ?? 0) * 100}
        size="sm"
        color={met ? achievedColor : undefined}
      />
    </Stack>
  )
}

/** The first trick entry still to practise, else the first one. */
function firstOpen(entries: PlanEntry[]): number {
  return Math.max(
    0,
    entries.findIndex((e) => !entryMet(e)),
  )
}

interface ZenPracticeProps {
  sessionId: string
}

function ZenPractice({ sessionId }: ZenPracticeProps) {
  const { t } = useTranslation()
  useScreenWakeLock()
  const queryClient = useQueryClient()
  const { settings, setSetting } = useDurationTimerSettings()
  const timer = useRunTimer(settings)
  const [showSettings, setShowSettings] = useState(false)

  const entriesQuery = useQuery(planQueries.entries(sessionId))
  const trickEntries = (entriesQuery.data ?? []).filter((e) => e.trickId)
  // The entry being practised, by position in the plan; null until the
  // plan has loaded, so the starting point is read from it once.
  const [index, setIndex] = useState<number | null>(null)
  const current = index ?? firstOpen(trickEntries)
  const entry = trickEntries[current] as PlanEntry | undefined
  // Without a plan, the trick is picked here instead.
  const [pickedTrickId, setPickedTrickId] = useState('')
  const trickId = entry?.trickId ?? pickedTrickId
  // A plan entry carries its trick, which is saved for offline with the plan.
  const fetched = useQuery({
    ...trickQueries.detail(trickId),
    enabled: trickId !== '' && !entry?.trick,
  }).data
  const trick = entry?.trick ?? fetched

  const [catches, setCatches] = useState<number | ''>('')
  const [side, setSide] = useState<HandSide | ''>('')
  const [logged, setLogged] = useState<string | null>(null)
  const oneSided = isOneSided(trick?.siteswap)
  const seconds = timer.result

  const step = (by: number) => {
    setIndex((current + by + trickEntries.length) % trickEntries.length)
    setLogged(null)
  }
  // Swipe to the next trick (left) or the previous (right), as the arrows do;
  // not while a run is timed or waits to be logged, when a stray swipe would put it on another trick.
  const swipe = useSwipe({
    onSwipe: (direction) => step(direction === 'left' ? 1 : -1),
    enabled: trickEntries.length > 1 && !timer.running && seconds === null && catches === '',
  })

  const summary = [
    seconds !== null ? formatDuration(seconds) : null,
    catches !== ''
      ? t('shared.countCatches', {
          defaultValue_one: '{{count}} catch',
          defaultValue_other: '{{count}} catches',
          count: catches,
        })
      : null,
  ]
    .filter(Boolean)
    .join(' · ')

  const log = useMutation({
    // The error shows in place of the "Logged" line.
    meta: { tourEvent: 'practice-logged', showsError: true },
    mutationFn: (trickId: string) => {
      // A run measured both ways is one catches log carrying its time.
      const [metric, value]: [Metric, number] =
        catches !== '' ? ['catches', catches] : ['duration', seconds!]
      return logPractice({
        id: uuidv7(),
        trickId,
        sessionId,
        metric,
        attempts: 1,
        sumValue: value,
        maxValue: value,
        minValue: value,
        performedAt: new Date().toISOString(),
        side: oneSided && side ? side : undefined,
        durationSeconds: catches !== '' && seconds !== null ? seconds : undefined,
      })
    },
    onSuccess: (_, trickId) => {
      setLogged(summary)
      setCatches('')
      timer.reset()
      invalidatePracticeData(queryClient, trickId)
      queryClient.invalidateQueries({ queryKey: practiceQueries.sessionLogs(sessionId).queryKey })
    },
  })

  const short = timer.stopped && seconds === null
  const canLog = trickId !== '' && (seconds !== null || catches !== '') && !timer.running

  return (
    <div className={classes.screen} {...swipe}>
      <Group justify="space-between" wrap="nowrap">
        {/* Mantine pushes the close button to the end of a header; here it leads. */}
        <Modal.CloseButton
          aria-label={t('ui.closeZenMode', 'Close zen mode')}
          size="lg"
          style={{ marginInlineStart: 0 }}
        />
        {/* The dialog's name for a screen reader; the screen itself stays bare. */}
        <Modal.Title>
          <VisuallyHidden>{t('shared.zenMode', 'Zen mode')}</VisuallyHidden>
        </Modal.Title>
        <ActionIcon
          size="lg"
          variant={showSettings ? 'light' : 'subtle'}
          color={neutralColor}
          aria-label={t('shared.timerSettings', 'Timer settings')}
          aria-expanded={showSettings}
          onClick={() => setShowSettings((s) => !s)}
        >
          <SettingsIcon size={22} />
        </ActionIcon>
      </Group>

      <Stack gap="xs">
        {trickEntries.length > 0 ? (
          <Group justify="space-between" wrap="nowrap">
            <ActionIcon
              size="xl"
              color={neutralColor}
              aria-label={t('shared.previousTrick', 'Previous trick')}
              onClick={() => step(-1)}
              disabled={trickEntries.length < 2}
            >
              <PreviousIcon size={28} />
            </ActionIcon>
            <Stack gap={0} align="center" miw={0}>
              <Text fz={28} fw={600} ta="center" lineClamp={2}>
                {trick ? trickLabel(trick) : ' '}
              </Text>
              <Text size="xs" c="dimmed">
                {current + 1}{' '}
                {t('ui.ofLengthInThePlan', 'of {{length}} in the plan', {
                  length: trickEntries.length,
                })}
              </Text>
            </Stack>
            <ActionIcon
              size="xl"
              color={neutralColor}
              aria-label={t('shared.nextTrick', 'Next trick')}
              onClick={() => step(1)}
              disabled={trickEntries.length < 2}
            >
              <NextIcon size={28} />
            </ActionIcon>
          </Group>
        ) : entriesQuery.isSuccess ? (
          <TrickPicker value={pickedTrickId} onChange={setPickedTrickId} size="sm" />
        ) : null}
        {entry ? <EntryProgress entry={entry} /> : null}
      </Stack>

      <Button
        className={classes.run}
        color={timer.running ? recordingColor : accentColor}
        variant={timer.stopped ? 'light' : 'filled'}
        onClick={timer.running ? timer.stop : timer.start}
      >
        <Stack gap={4} align="center">
          <Text
            fz={56}
            fw={600}
            ff="monospace"
            lh={1}
            c={
              (timer.running || timer.stopped) && !meetsMinimum(timer.counted, settings)
                ? 'dimmed'
                : undefined
            }
          >
            {formatClock(Math.floor(timer.counted))}
          </Text>
          <Group gap={6} wrap="nowrap">
            {timer.running ? (
              <StopIcon size={20} weight="fill" />
            ) : (
              <PlayIcon size={20} weight="fill" />
            )}
            <Text fz="lg" fw={600} inherit>
              {timer.running
                ? t('shared.stop', 'Stop')
                : timer.stopped
                  ? t('ui.again', 'Again')
                  : t('shared.start', 'Start')}
            </Text>
          </Group>
        </Stack>
      </Button>

      {showSettings ? (
        <Stack gap="sm">
          <TimerSettingsFields settings={settings} setSetting={setSetting} size="md" />
          <Button variant="default" onClick={() => setShowSettings(false)}>
            {t('common:done', 'Done')}
          </Button>
        </Stack>
      ) : (
        <Stack gap="sm">
          {short ? (
            <Text size="sm" c={dangerColor} ta="center">
              {settings.minimumSeconds > 1
                ? t(
                    'ui.shorterThanTheMinimumOfMinimumSecondsSo',
                    "Shorter than the minimum of {{minimumSeconds}}, so the time doesn't count.",
                    { minimumSeconds: formatDuration(settings.minimumSeconds) },
                  )
                : t('shared.tooShortToCount', 'Too short to count.')}
            </Text>
          ) : null}
          <Group gap="xs" wrap="nowrap" align="flex-end">
            <NumberInput
              size="lg"
              label={t('shared.catchesLabel', 'Catches')}
              placeholder={t('ui.optional', 'Optional')}
              value={catches}
              onChange={(v) => setCatches(typeof v === 'number' ? v : '')}
              min={0}
              allowDecimal={false}
              hideControls
              flex={1}
            />
            {oneSided ? <HandSidePicker value={side} onChange={setSide} /> : null}
          </Group>
          <Group gap="xs" wrap="nowrap">
            <Button
              size="lg"
              flex={1}
              onClick={() => log.mutate(trickId)}
              loading={log.isPending}
              disabled={!canLog}
            >
              {summary
                ? t('ui.logSummary', 'Log {{summary}}', { summary })
                : t('shared.log', 'Log')}
            </Button>
            {timer.stopped || catches !== '' ? (
              <Tooltip label={t('ui.discardThisRun', 'Discard this run')}>
                <ActionIcon
                  size={50}
                  variant="default"
                  aria-label={t('ui.discardThisRun', 'Discard this run')}
                  onClick={() => {
                    timer.reset()
                    setCatches('')
                  }}
                >
                  <RemoveIcon size={22} />
                </ActionIcon>
              </Tooltip>
            ) : null}
          </Group>
          <Text
            size="sm"
            c={log.isError ? dangerColor : 'dimmed'}
            ta="center"
            mih={22}
            aria-live="polite"
          >
            {log.isError
              ? errorMessage(log.error)
              : logged
                ? t('ui.logged', 'Logged {{logged}}.', { logged })
                : ''}
          </Text>
        </Stack>
      )}
    </div>
  )
}

interface ZenModeProps extends ZenPracticeProps {
  opened: boolean
  onClose: () => void
}

/**
 * A full-screen practice timer for a phone propped up nearby: the trick
 * from the session's plan (stepped through with the arrows), one large
 * start/stop button, and the run logged as its time, its catches, or both
 * in one tap. The timer settings open in place rather than in another
 * dialog, and the screen is kept awake while it is open. For timing a
 * single run inside a log form, DurationTimer is the small version.
 */
export function ZenMode({ opened, onClose, ...props }: ZenModeProps) {
  return (
    <Modal.Root opened={opened} onClose={onClose} fullScreen>
      <Modal.Content>
        <Modal.Body className={classes.body}>
          <ZenPractice {...props} />
        </Modal.Body>
      </Modal.Content>
    </Modal.Root>
  )
}
