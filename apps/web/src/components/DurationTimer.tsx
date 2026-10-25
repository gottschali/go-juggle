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
import { useDisclosure } from '@mantine/hooks'
import { useState } from 'react'
import { accentColor, dangerColor, neutralColor, recordingColor } from '../colors'
import { useDurationTimerSettings, useRunTimer } from '../hooks/useRunTimer'
import { PlayIcon, RemoveIcon, SettingsIcon, StopIcon, TimerIcon } from '../icons'
import { formatClock, formatDuration } from '../lib/duration'
import { meetsMinimum, type DurationTimerSettings } from '../lib/durationTimer'
import { DurationInput } from './DurationInput'

/**
 * The timer's settings, edited in place: what is taken off every run, the
 * shortest run that counts, and the ticking. Shared by the stopwatch here
 * and the zen mode, which read the same stored settings.
 */
export function TimerSettingsFields({
  settings,
  setSetting,
  size = 'xs',
}: {
  settings: DurationTimerSettings
  setSetting: <K extends keyof DurationTimerSettings>(
    key: K,
    value: DurationTimerSettings[K],
  ) => void
  size?: 'xs' | 'md'
}) {
  const durationSetting = (
    key: 'subtractSeconds' | 'minimumSeconds' | 'tickEverySeconds',
    label: string,
    description: string,
  ) => (
    <DurationInput
      size={size}
      withHours={false}
      label={label}
      description={description}
      value={settings[key]}
      onChange={(v) => setSetting(key, v === '' ? 0 : v)}
    />
  )
  return (
    <Stack gap="xs">
      {durationSetting(
        'subtractSeconds',
        'Subtract',
        'Taken off every run, for starting and stopping the timer',
      )}
      {durationSetting('minimumSeconds', 'Minimum', 'Shorter runs do not count')}
      <Switch
        size={size}
        label="Tick while timing"
        checked={settings.ticks}
        onChange={(e) => setSetting('ticks', e.currentTarget.checked)}
      />
      {settings.ticks ? durationSetting('tickEverySeconds', 'Tick every', '') : null}
    </Stack>
  )
}

interface DurationTimerProps {
  /** Takes a timed run's duration, in whole seconds. */
  onUse: (seconds: number) => void
}

/**
 * A stopwatch for timing a duration trick, behind a timer button next to
 * the duration fields. The run can be shortened by a fixed start/stop
 * time, must reach a minimum to count, and can tick audibly as it goes;
 * once stopped it's either used as the value or discarded. The settings
 * are per device (local storage), like the sound they control. For timing
 * run after run on a phone, ZenMode is the full-screen version.
 */
export function DurationTimer({ onUse }: DurationTimerProps) {
  const [opened, { set: setOpened, close, toggle }] = useDisclosure(false)
  const [showSettings, setShowSettings] = useState(false)
  const { settings, setSetting } = useDurationTimerSettings()
  const { running, stopped, counted, result, start, stop, reset } = useRunTimer(settings)

  const use = () => {
    if (result === null) return
    onUse(result)
    reset()
    close()
  }

  return (
    <Popover opened={opened} onChange={setOpened} position="bottom-end" trapFocus>
      <Tooltip label={running ? 'Timer running' : 'Time it'} disabled={opened}>
        <Popover.Target>
          <ActionIcon
            size="sm"
            variant={running ? 'light' : 'subtle'}
            color={running ? recordingColor : accentColor}
            onClick={toggle}
            aria-label="Timer"
          >
            <TimerIcon size={16} weight={running ? 'fill' : 'regular'} />
          </ActionIcon>
        </Popover.Target>
      </Tooltip>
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
            <TimerSettingsFields settings={settings} setSetting={setSetting} />
          </Collapse>
        </Stack>
      </Popover.Dropdown>
    </Popover>
  )
}
