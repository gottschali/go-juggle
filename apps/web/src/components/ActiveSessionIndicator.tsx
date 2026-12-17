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
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { endPracticeSession } from '../api/practice'
import { sessionHref, useActiveSession } from '../context/activeSession'
import type { PracticeSession } from '../api/types'
import { formatClock } from '../lib/duration'
import { invalidateSessionEnd } from '../lib/invalidate'
import { isPaused, practicedSeconds } from '../lib/practiceSession'
import { EndSessionDialog } from './EndSessionDialog'
import classes from './ActiveSessionIndicator.module.css'
import { RemoveIcon } from '../icons'
import { dangerColor, warningTextColor } from '../colors'
import { useTranslation } from 'react-i18next'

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
  const { t } = useTranslation()
  const [asking, setAsking] = useState(false)
  const started = new Date(session.startedAt).toLocaleString([], {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
  return (
    <Group gap={2} wrap="nowrap">
      <Tooltip
        label={t('practice.activeSessionIndicator.sessionNeverEnded', {
          session: t('practice.sessionStarted', { started }),
        })}
      >
        <UnstyledButton
          component={Link}
          to={sessionHref(session.id)}
          aria-label={t('practice.activeSessionIndicator.goUnendedSession')}
        >
          <Group gap={6} wrap="nowrap">
            <span className={classes.forgottenDot} />
            <Text size="sm" fw={500} c={warningTextColor}>
              {t('practice.activeSessionIndicator.unendedSession')}
            </Text>
          </Group>
        </UnstyledButton>
      </Tooltip>
      {suggestedEnd ? (
        <>
          <Tooltip label={t('practice.activeSessionIndicator.sayWhenEnded')}>
            <ActionIcon
              size="xs"
              color={dangerColor}
              aria-label={t('practice.activeSessionIndicator.endUnendedSession')}
              onClick={() => setAsking(true)}
            >
              <RemoveIcon size={12} />
            </ActionIcon>
          </Tooltip>
          <EndSessionDialog
            session={session}
            suggestedEnd={suggestedEnd}
            opened={asking}
            onClose={() => setAsking(false)}
          />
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
  const { t } = useTranslation()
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
      <Tooltip label={t('practice.activeSessionIndicator.endSession')}>
        <ActionIcon
          size="xs"
          color={dangerColor}
          aria-label={t('practice.activeSessionIndicator.endSession')}
          onClick={() => setAsking(true)}
        >
          <RemoveIcon size={12} />
        </ActionIcon>
      </Tooltip>
      <Modal
        opened={asking}
        onClose={() => setAsking(false)}
        title={t('practice.activeSessionIndicator.endThis')}
        centered
      >
        <Stack gap="sm">
          <Text size="sm">
            {t('practice.activeSessionIndicator.sessionRunningSince', {
              started: clockTime(session.startedAt),
            })}
          </Text>
          <Group justify="flex-end" gap="xs">
            <Button variant="default" onClick={() => setAsking(false)}>
              {t('practice.activeSessionIndicator.keepPractising')}
            </Button>
            <Button
              color={dangerColor}
              onClick={() => end.mutate()}
              loading={end.isPending}
              data-autofocus
            >
              {t('practice.endSessionButton')}
            </Button>
          </Group>
        </Stack>
      </Modal>
    </>
  )
}

function RunningSession({ session }: { session: PracticeSession }) {
  const { t } = useTranslation()
  const now = useNow()
  const paused = isPaused(session)
  const label = paused
    ? t('practice.activeSessionIndicator.sessionPaused', {
        clockTime: clockTime(session.pausedAt!),
      })
    : t('practice.activeSessionIndicator.sessionRunning', {
        clockTime: clockTime(session.startedAt),
      })
  const clock = formatClock(practicedSeconds(session, now))
  return (
    <Group gap={2} wrap="nowrap">
      <Tooltip label={label}>
        <UnstyledButton
          component={Link}
          to={sessionHref(session.id)}
          // The clock is the visible text, so the name carries it too.
          aria-label={t('practice.activeSessionIndicator.goRunningPractice', { clock })}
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
