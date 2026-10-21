import {
  ActionIcon,
  Button,
  Collapse,
  Group,
  Popover,
  Stack,
  Switch,
  Text,
  Tooltip,
} from '@mantine/core'
import { useLocalStorage, useDisclosure } from '@mantine/hooks'
import { useEffect, useRef, useState } from 'react'
import { accentColor, dangerColor, neutralColor, recordingColor } from '../colors'
import { PlayIcon, RemoveIcon, SettingsIcon, StopIcon, TimerIcon } from '../icons'
import { playTone, resumeAudio } from '../lib/beatAudio'
import { formatClock, formatDuration } from '../lib/duration'
import {
  countedSeconds,
  crossedTick,
  defaultDurationTimerSettings,
  loggedSeconds,
  meetsMinimum,
  type DurationTimerSettings,
} from '../lib/durationTimer'
import { DurationInput } from './DurationInput'

interface DurationTimerProps {
  /** Takes a timed run's duration, in whole seconds. */
  onUse: (seconds: number) => void
}

/**
 * A stopwatch for timing a duration trick, behind a timer button next to
 * the duration fields. The run can be shortened by a fixed start/stop
 * time, must reach a minimum to count, and can tick audibly as it goes;
 * once stopped it's either used as the value or discarded. The settings
 * are per device (local storage), like the sound they control.
 */
export function DurationTimer({ onUse }: DurationTimerProps) {
  const [opened, { set: setOpened, close, toggle }] = useDisclosure(false)
  const [showSettings, setShowSettings] = useState(false)
  const [storedSettings, setSettings] = useLocalStorage<Partial<DurationTimerSettings>>({
    key: 'duration-timer',
    defaultValue: defaultDurationTimerSettings,
  })
  // Fill in settings added after the stored ones were saved.
  const settings: DurationTimerSettings = { ...defaultDurationTimerSettings, ...storedSettings }
  const setSetting = <K extends keyof DurationTimerSettings>(
    key: K,
    value: DurationTimerSettings[K],
  ) => setSettings((current) => ({ ...defaultDurationTimerSettings, ...current, [key]: value }))

  // performance.now() when the run started; the run's length once stopped.
  const [startedAt, setStartedAt] = useState<number | null>(null)
  const [stoppedMs, setStoppedMs] = useState<number | null>(null)
  const [now, setNow] = useState(0)
  const lastCounted = useRef(0)
  // The ticking interval reads the latest settings without restarting.
  const settingsRef = useRef(settings)
  useEffect(() => {
    settingsRef.current = settings
  })

  useEffect(() => {
    if (startedAt === null) return
    const id = window.setInterval(() => {
      const t = performance.now()
      const counted = countedSeconds(t - startedAt, settingsRef.current)
      if (crossedTick(lastCounted.current, counted, settingsRef.current))
        playTone(1320, { durationMs: 90 })
      lastCounted.current = counted
      setNow(t)
    }, 100)
    return () => window.clearInterval(id)
  }, [startedAt])

  const running = startedAt !== null
  const stopped = stoppedMs !== null
  const elapsedMs = running ? Math.max(0, now - startedAt) : (stoppedMs ?? 0)
  const counted = countedSeconds(elapsedMs, settings)
  const result = stopped ? loggedSeconds(stoppedMs, settings) : null

  const start = () => {
    // Audio may only start from a user gesture.
    if (settings.ticks) resumeAudio()
    const t = performance.now()
    lastCounted.current = 0
    setStoppedMs(null)
    setNow(t)
    setStartedAt(t)
  }
  const stop = () => {
    if (startedAt === null) return
    setStoppedMs(performance.now() - startedAt)
    setStartedAt(null)
  }
  const reset = () => {
    setStartedAt(null)
    setStoppedMs(null)
  }
  const use = () => {
    if (result === null) return
    onUse(result)
    reset()
    close()
  }

  const durationSetting = (
    key: 'subtractSeconds' | 'minimumSeconds' | 'tickEverySeconds',
    label: string,
    description: string,
  ) => (
    <DurationInput
      size="xs"
      withHours={false}
      label={label}
      description={description}
      value={settings[key]}
      onChange={(v) => setSetting(key, v === '' ? 0 : v)}
    />
  )

  return (
    <Popover
      opened={opened}
      onChange={setOpened}
      position="bottom-end"
      withArrow
      shadow="md"
      trapFocus
    >
      <Popover.Target>
        <Tooltip label={running ? 'Timer running' : 'Time it'} disabled={opened}>
          <ActionIcon
            size="sm"
            variant={running ? 'light' : 'subtle'}
            color={running ? recordingColor : accentColor}
            onClick={toggle}
            aria-label="Timer"
          >
            <TimerIcon size={16} weight={running ? 'fill' : 'regular'} />
          </ActionIcon>
        </Tooltip>
      </Popover.Target>
      <Popover.Dropdown>
        <Stack gap="xs" w={240}>
          <Text
            ta="center"
            fz={40}
            fw={600}
            ff="monospace"
            c={(running || stopped) && !meetsMinimum(counted, settings) ? 'dimmed' : undefined}
            aria-live="off"
          >
            {formatClock(Math.floor(counted))}
          </Text>

          {running && settings.minimumSeconds > 0 && !meetsMinimum(counted, settings) ? (
            <Text size="xs" c="dimmed" ta="center">
              Counts from {formatDuration(settings.minimumSeconds)}
            </Text>
          ) : null}

          {stopped && result === null ? (
            <Text size="xs" c={dangerColor} ta="center">
              {settings.minimumSeconds > 1
                ? `Shorter than the minimum of ${formatDuration(settings.minimumSeconds)}, so it doesn't count.`
                : 'Too short to count.'}
            </Text>
          ) : null}

          {stopped ? (
            <Group gap="xs" grow>
              <Button size="sm" onClick={use} disabled={result === null}>
                {result === null ? 'Use' : `Use ${formatDuration(result)}`}
              </Button>
              <Button
                size="sm"
                variant="default"
                leftSection={<RemoveIcon size={14} />}
                onClick={reset}
              >
                Discard
              </Button>
            </Group>
          ) : (
            <Button
              size="lg"
              fullWidth
              color={running ? recordingColor : undefined}
              leftSection={
                running ? (
                  <StopIcon size={18} weight="fill" />
                ) : (
                  <PlayIcon size={18} weight="fill" />
                )
              }
              onClick={running ? stop : start}
            >
              {running ? 'Stop' : 'Start'}
            </Button>
          )}

          <Button
            size="compact-xs"
            variant="subtle"
            color={neutralColor}
            leftSection={<SettingsIcon size={12} />}
            onClick={() => setShowSettings((s) => !s)}
            aria-expanded={showSettings}
          >
            Timer settings
          </Button>
          <Collapse expanded={showSettings}>
            <Stack gap="xs">
              {durationSetting(
                'subtractSeconds',
                'Subtract',
                'Taken off every run, for starting and stopping the timer',
              )}
              {durationSetting('minimumSeconds', 'Minimum', 'Shorter runs do not count')}
              <Switch
                size="xs"
                label="Tick while timing"
                checked={settings.ticks}
                onChange={(e) => setSetting('ticks', e.currentTarget.checked)}
              />
              {settings.ticks ? durationSetting('tickEverySeconds', 'Tick every', '') : null}
            </Stack>
          </Collapse>
        </Stack>
      </Popover.Dropdown>
    </Popover>
  )
}
