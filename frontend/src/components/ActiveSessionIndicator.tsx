import { Group, Text, Tooltip, UnstyledButton } from '@mantine/core'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { sessionHref, useActiveSession } from '../context/activeSession'
import { formatClock } from '../lib/duration'
import classes from './ActiveSessionIndicator.module.css'

/** Seconds since an ISO time, ticking once a second. */
function useElapsed(since: string): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  return Math.max(0, (now - new Date(since).getTime()) / 1000)
}

function RunningSession({ id, startedAt }: { id: string; startedAt: string }) {
  const elapsed = useElapsed(startedAt)
  return (
    <Tooltip label={`Practice session running since ${new Date(startedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`}>
      <UnstyledButton component={Link} to={sessionHref(id)} aria-label="Go to the running practice session">
        <Group gap={6} wrap="nowrap">
          <span className={classes.dot} />
          <Text size="sm" fw={500} style={{ fontVariantNumeric: 'tabular-nums' }}>
            {formatClock(elapsed)}
          </Text>
        </Group>
      </UnstyledButton>
    </Tooltip>
  )
}

/** A pulsing red dot and the session's running time while a practice session is on; links to it. */
export function ActiveSessionIndicator() {
  const { session } = useActiveSession()
  if (!session) return null
  return <RunningSession id={session.id} startedAt={session.startedAt} />
}
