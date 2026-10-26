import {
  ActionIcon,
  Button,
  Group,
  Modal,
  Stack,
  Text,
  Tooltip,
  UnstyledButton,
} from '@mantine/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Suspense, lazy, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { endPracticeSession } from '../api/practice'
import { sessionHref, useActiveSession } from '../context/activeSession'
import type { PracticeSession } from '../api/types'
import { formatClock } from '../lib/duration'
import { invalidateSessionEnd } from '../lib/invalidate'
import { isPaused, practicedSeconds } from '../lib/practiceSession'
import classes from './ActiveSessionIndicator.module.css'
import { RemoveIcon } from '../icons'
import { dangerColor, warningTextColor } from '../colors'

// The header is on every page, the dialog (and its date picker) only for
// an unended session: loaded when asked for, it stays out of the first load.
const EndSessionDialog = lazy(() =>
  import('./EndSessionDialog').then((m) => ({ default: m.EndSessionDialog })),
)

/** The current time, ticking once a second. */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  return now
}

const clockTime = (iso: string) =>
  new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

/** A session left running: no clock (it would only count idle hours), a call to set its end. */
function ForgottenSession({
  session,
  suggestedEnd,
}: {
  session: PracticeSession
  suggestedEnd: Date | null
}) {
  const [asking, setAsking] = useState(false)
  const started = new Date(session.startedAt).toLocaleString([], {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
  return (
    <Group gap={2} wrap="nowrap">
      <Tooltip label={`Your session from ${started} was never ended: set when it ended`}>
        <UnstyledButton
          component={Link}
          to={sessionHref(session.id)}
          aria-label="Go to the unended session"
        >
          <Group gap={6} wrap="nowrap">
            <span className={classes.forgottenDot} />
            <Text size="sm" fw={500} c={warningTextColor}>
              Unended session
            </Text>
          </Group>
        </UnstyledButton>
      </Tooltip>
      {suggestedEnd ? (
        <>
          <Tooltip label="Say when it ended">
            <ActionIcon
              size="xs"
              color={dangerColor}
              aria-label="End the unended session"
              onClick={() => setAsking(true)}
            >
              <RemoveIcon size={12} />
            </ActionIcon>
          </Tooltip>
          {asking ? (
            <Suspense fallback={null}>
              <EndSessionDialog
                session={session}
                suggestedEnd={suggestedEnd}
                opened
                onClose={() => setAsking(false)}
              />
            </Suspense>
          ) : null}
        </>
      ) : null}
    </Group>
  )
}

/**
 * The way out of the indicator: like closing a private tab, dismissing
 * the session asks first, since the session, not the badge, is what
 * would go away.
 */
function DismissSession({ session }: { session: PracticeSession }) {
  const queryClient = useQueryClient()
  const [asking, setAsking] = useState(false)
  const end = useMutation({
    mutationFn: () => endPracticeSession(session.id, new Date().toISOString()),
    // Ending a session grades its tricks for review, so more than the
    // session list has to be refreshed.
    onSuccess: () => {
      invalidateSessionEnd(queryClient)
      setAsking(false)
    },
  })
  return (
    <>
      <Tooltip label="End this session">
        <ActionIcon
          size="xs"
          color={dangerColor}
          aria-label="End this session"
          onClick={() => setAsking(true)}
        >
          <RemoveIcon size={12} />
        </ActionIcon>
      </Tooltip>
      <Modal opened={asking} onClose={() => setAsking(false)} title="End this session?" centered>
        <Stack gap="sm">
          <Text size="sm">
            Your session has been running since {clockTime(session.startedAt)}. Ending it now closes
            it and grades the tricks you practised; what you logged stays either way.
          </Text>
          <Group justify="flex-end" gap="xs">
            <Button variant="default" onClick={() => setAsking(false)}>
              Keep practising
            </Button>
            <Button
              color={dangerColor}
              onClick={() => end.mutate()}
              loading={end.isPending}
              data-autofocus
            >
              End session
            </Button>
          </Group>
        </Stack>
      </Modal>
    </>
  )
}

function RunningSession({ session }: { session: PracticeSession }) {
  const now = useNow()
  const paused = isPaused(session)
  const label = paused
    ? `Practice session paused since ${clockTime(session.pausedAt!)}`
    : `Practice session running since ${clockTime(session.startedAt)}`
  const clock = formatClock(practicedSeconds(session, now))
  return (
    <Group gap={2} wrap="nowrap">
      <Tooltip label={label}>
        <UnstyledButton
          component={Link}
          to={sessionHref(session.id)}
          // The clock is the visible text, so the name carries it too.
          aria-label={`Go to the running practice session, ${clock}`}
        >
          <Group gap={6} wrap="nowrap">
            <span className={paused ? classes.pausedDot : classes.dot} />
            <Text
              size="sm"
              fw={500}
              c={paused ? 'dimmed' : undefined}
              style={{ fontVariantNumeric: 'tabular-nums' }}
            >
              {clock}
            </Text>
          </Group>
        </UnstyledButton>
      </Tooltip>
      <DismissSession session={session} />
    </Group>
  )
}

/**
 * A pulsing red dot and the time practiced while a practice session is on
 * (a still gray one while it's paused, a yellow one for a session left
 * running); links to the session, and can be dismissed, which asks to end
 * the session rather than just hiding the badge.
 */
export function ActiveSessionIndicator() {
  const { session, forgotten, suggestedEnd } = useActiveSession()
  if (!session) return null
  return forgotten ? (
    <ForgottenSession session={session} suggestedEnd={suggestedEnd} />
  ) : (
    <RunningSession session={session} />
  )
}
