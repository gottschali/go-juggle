import { Button, Group, Stack, Text } from '@mantine/core'
import { DoneIcon } from '../icons'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { logPractice } from '../api/practice'
import { useActiveSession } from '../context/activeSession'
import type { Metric } from '../api/types'
import { invalidatePracticeData } from '../lib/practiceQueries'
import { MetricValueInput } from './MetricValueInput'
import { TrickPicker } from './TrickPicker'
import { uuidv7 } from '../lib/uuid'
import { dangerColor } from '../colors'

interface LogPracticeFormProps {
  /** Fixes the trick (e.g. opened from a trick's detail page). Omit to show a trick picker. */
  trickId?: string
  /**
   * Attaches the log to a session (e.g. opened from a session's detail
   * page). Without one, logs go into the running session, if any.
   */
  sessionId?: string
  onLogged?: () => void
  /** When the logs are dated, as an ISO time; now by default. */
  performedAt?: string
}

/**
 * The primary "log a practice attempt" flow: as few fields as the hybrid-
 * grain model allows for the common case. Always creates a single
 * observation (attempts=1) -- entering pre-aggregated summaries isn't a UI
 * flow here. Each metric asks for one numeric value, stored as
 * sum=max=min since n=1 means they're all the same reading.
 */
export function LogPracticeForm({ trickId: fixedTrickId, sessionId: givenSessionId, onLogged, performedAt }: LogPracticeFormProps) {
  const queryClient = useQueryClient()
  const running = useActiveSession()
  // A forgotten session takes no new logs: it's asked about instead.
  const sessionId = givenSessionId ?? (running.forgotten ? undefined : running.session?.id)
  const [trickId, setTrickId] = useState(fixedTrickId ?? '')
  const [metric, setMetric] = useState<Metric>('catches')
  const [value, setValue] = useState<number | ''>('')

  const mutation = useMutation({
    mutationFn: () =>
      logPractice({
        id: uuidv7(),
        trickId,
        sessionId,
        metric,
        attempts: 1,
        sumValue: Number(value),
        maxValue: Number(value),
        minValue: Number(value),
        performedAt: performedAt ?? new Date().toISOString(),
      }),
    onSuccess: () => {
      setValue('')
      invalidatePracticeData(queryClient, trickId)
      if (sessionId) queryClient.invalidateQueries({ queryKey: ['session-logs', sessionId] })
      onLogged?.()
    },
  })

  const canSubmit = trickId !== '' && value !== ''

  return (
    <Stack gap="xs">
      {fixedTrickId ? null : <TrickPicker value={trickId} onChange={(id) => setTrickId(id)} />}
      <Group gap="xs" wrap="nowrap">
        <MetricValueInput metric={metric} onMetricChange={setMetric} value={value} onValueChange={setValue} />
        <Button
          size="xs"
          leftSection={<DoneIcon size={14} />}
          onClick={() => mutation.mutate()}
          loading={mutation.isPending}
          disabled={!canSubmit}
        >
          Log
        </Button>
      </Group>
      {mutation.isError ? (
        <Text size="xs" c={dangerColor}>
          {(mutation.error as Error).message}
        </Text>
      ) : null}
    </Stack>
  )
}
