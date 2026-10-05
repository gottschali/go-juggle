import { Group, Text, Tooltip, UnstyledButton } from '@mantine/core'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { sessionHref, useActiveSession } from '../context/activeSession'
import type { PracticeSession } from '../api/types'
import { formatClock } from '../lib/duration'
import { isPaused, practicedSeconds } from '../lib/practiceSession'
import classes from './ActiveSessionIndicator.module.css'

/** The current time, ticking once a second. */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  return now
}

const clockTime = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

function RunningSession({ session }: { session: PracticeSession }) {
  const now = useNow()
  const paused = isPaused(session)
  const label = paused
    ? `Practice session paused since ${clockTime(session.pausedAt!)}`
    : `Practice session running since ${clockTime(session.startedAt)}`
  return (
    <Tooltip label={label}>
      <UnstyledButton component={Link} to={sessionHref(session.id)} aria-label="Go to the running practice session">
        <Group gap={6} wrap="nowrap">
          <span className={paused ? classes.pausedDot : classes.dot} />
          <Text size="sm" fw={500} c={paused ? 'dimmed' : undefined} style={{ fontVariantNumeric: 'tabular-nums' }}>
            {formatClock(practicedSeconds(session, now))}
          </Text>
        </Group>
      </UnstyledButton>
    </Tooltip>
  )
}

/**
 * A pulsing red dot and the time practiced while a practice session is on
 * (a still gray one while it's paused); links to the session.
 */
export function ActiveSessionIndicator() {
  const { session } = useActiveSession()
  if (!session) return null
  return <RunningSession session={session} />
}
