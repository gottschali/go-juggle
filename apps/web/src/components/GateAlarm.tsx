import { ActionIcon, Badge, Group, Tooltip } from '@mantine/core'
import { useEffect, useState } from 'react'
import { AlarmIcon, StopIcon } from '../icons'
import { playChord, resumeAudio } from '../lib/beatAudio'
import { formatClock, formatDuration } from '../lib/duration'
import { alarmColor, neutralColor } from '../colors'

/** Two tones together, twice, so the ring carries over a room with juggling in it. */
const ALARM_TONES = [880, 1174]

function ring() {
  playChord(ALARM_TONES, { durationMs: 260, gain: 0.25 })
  window.setTimeout(() => playChord(ALARM_TONES, { durationMs: 260, gain: 0.25 }), 340)
}

/**
 * The alarm on a plan entry's duration gate: ten minutes so the warmup
 * ends, fifteen so the work on the hard pattern stops (docs/adr/0002). A
 * total duration is the one bar whose crossing the clock can predict, so
 * it is the one that can ring: this counts the entry's remaining budget
 * down and sounds when it is up.
 *
 * The countdown is wall-clock time from when it was started, not the
 * logged duration: logs arrive afterwards, which is exactly why the
 * clock has to do the predicting.
 */
export function GateAlarm({ seconds, label }: { seconds: number; label: string }) {
  const [endsAt, setEndsAt] = useState<number | null>(null)
  const [rang, setRang] = useState(false)
  const [now, setNow] = useState(() => Date.now())

  // One timeout for the ring itself, so it sounds at the moment the gate
  // is crossed rather than at the next tick, and an interval only to keep
  // the countdown on screen moving.
  useEffect(() => {
    if (endsAt === null || rang) return
    const alarm = window.setTimeout(
      () => {
        setRang(true)
        ring()
      },
      Math.max(0, endsAt - Date.now()),
    )
    const tick = window.setInterval(() => setNow(Date.now()), 500)
    return () => {
      window.clearTimeout(alarm)
      window.clearInterval(tick)
    }
  }, [endsAt, rang])

  const stop = () => {
    setEndsAt(null)
    setRang(false)
  }

  if (rang) {
    return (
      <Tooltip label={`${label}: the time is up`}>
        <Badge
          size="sm"
          color={alarmColor}
          leftSection={<AlarmIcon size={11} />}
          style={{ cursor: 'pointer' }}
          onClick={stop}
        >
          Time
        </Badge>
      </Tooltip>
    )
  }

  if (endsAt !== null) {
    return (
      <Group gap={2} wrap="nowrap">
        <Badge size="sm" variant="light" color={alarmColor} leftSection={<AlarmIcon size={11} />}>
          {formatClock(Math.max(0, (endsAt - now) / 1000))}
        </Badge>
        <Tooltip label="Stop the alarm">
          <ActionIcon
            variant="subtle"
            size="sm"
            color={neutralColor}
            aria-label={`Stop the alarm for ${label}`}
            onClick={stop}
          >
            <StopIcon size={12} />
          </ActionIcon>
        </Tooltip>
      </Group>
    )
  }

  return (
    <Tooltip label={`Ring in ${formatDuration(seconds)}`}>
      <ActionIcon
        variant="subtle"
        size="sm"
        color={alarmColor}
        aria-label={`Start the alarm for ${label}`}
        // Browsers only let audio start from a gesture, so the context is
        // resumed here rather than when the countdown runs out.
        onClick={() => {
          resumeAudio()
          setEndsAt(Date.now() + seconds * 1000)
        }}
        disabled={seconds <= 0}
      >
        <AlarmIcon size={14} />
      </ActionIcon>
    </Tooltip>
  )
}
