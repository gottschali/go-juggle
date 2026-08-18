import { Button, Group, NumberInput, SegmentedControl, Stack, Text } from '@mantine/core'
import { CheckIcon } from '@phosphor-icons/react/dist/icons/Check'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { fetchLeastRecentlyPracticed, logPractice } from '../api/practice'
import { createTrick } from '../api/tricks'
import type { Metric } from '../api/types'
import { CreatableSelect } from './CreatableSelect'
import { uuidv7 } from '../lib/uuid'

const metricOptions: { value: Metric; label: string }[] = [
  { value: 'catches', label: 'Catches' },
  { value: 'duration', label: 'Duration (s)' },
  { value: 'qualify', label: 'Qualify' },
]

interface LogPracticeFormProps {
  /** Fixes the trick (e.g. opened from a trick's detail page). Omit to show a trick picker. */
  trickId?: string
  /** Attaches the log to a session (e.g. opened from a session's detail page). */
  sessionId?: string
  onLogged?: () => void
}

/**
 * The primary "log a practice attempt" flow: as few fields as the hybrid-
 * grain model allows for the common case. Always creates a single
 * observation (attempts=1) -- entering pre-aggregated summaries isn't a UI
 * flow here. catches/duration ask for one numeric value (stored as
 * sum=max=min, since n=1 means they're all the same reading); qualify is
 * pass/fail instead of a number.
 */
export function LogPracticeForm({ trickId: fixedTrickId, sessionId, onLogged }: LogPracticeFormProps) {
  const queryClient = useQueryClient()
  const tricksQuery = useQuery({
    queryKey: ['tricks-least-recent', 500],
    queryFn: () => fetchLeastRecentlyPracticed(500),
    enabled: !fixedTrickId,
  })
  const [trickId, setTrickId] = useState(fixedTrickId ?? '')

  const createTrickMutation = useMutation({
    mutationFn: (name: string) => createTrick(uuidv7(), name),
    onSuccess: (trick) => {
      setTrickId(trick.id)
      queryClient.invalidateQueries({ queryKey: ['tricks-least-recent'] })
      queryClient.invalidateQueries({ queryKey: ['tricks'] })
    },
  })
  const [metric, setMetric] = useState<Metric>('catches')
  const [value, setValue] = useState<number | ''>('')
  const [qualified, setQualified] = useState<'yes' | 'no'>('yes')

  const mutation = useMutation({
    mutationFn: () =>
      logPractice({
        id: uuidv7(),
        trickId,
        sessionId,
        metric,
        attempts: 1,
        sumValue: metric === 'qualify' ? undefined : Number(value),
        maxValue: metric === 'qualify' ? undefined : Number(value),
        minValue: metric === 'qualify' ? undefined : Number(value),
        successes: metric === 'qualify' ? (qualified === 'yes' ? 1 : 0) : undefined,
        performedAt: new Date().toISOString(),
      }),
    onSuccess: () => {
      setValue('')
      queryClient.invalidateQueries({ queryKey: ['trick-stats', trickId] })
      queryClient.invalidateQueries({ queryKey: ['trick-logs', trickId] })
      queryClient.invalidateQueries({ queryKey: ['least-recent'] })
      if (sessionId) queryClient.invalidateQueries({ queryKey: ['session-logs', sessionId] })
      onLogged?.()
    },
  })

  const canSubmit = trickId !== '' && (metric === 'qualify' || value !== '')

  return (
    <Stack gap="xs">
      {fixedTrickId ? null : (
        <CreatableSelect
          placeholder="Which trick?"
          data={(tricksQuery.data ?? []).map((s) => ({ value: s.trick.id, label: s.trick.name ?? '(unnamed)' }))}
          value={trickId || null}
          onSelect={setTrickId}
          onCreate={(name) => createTrickMutation.mutate(name)}
          creating={createTrickMutation.isPending}
        />
      )}
      <Group gap="xs" wrap="nowrap">
        <SegmentedControl
          size="xs"
          value={metric}
          onChange={(v) => setMetric(v as Metric)}
          data={metricOptions}
        />
        {metric === 'qualify' ? (
          <SegmentedControl
            size="xs"
            value={qualified}
            onChange={(v) => setQualified(v as 'yes' | 'no')}
            data={[
              { value: 'yes', label: 'Qualified' },
              { value: 'no', label: 'Missed' },
            ]}
          />
        ) : (
          <NumberInput
            size="xs"
            placeholder={metric === 'catches' ? 'Catches' : 'Seconds'}
            value={value}
            onChange={(v) => setValue(typeof v === 'number' ? v : '')}
            min={0}
            w={120}
          />
        )}
        <Button
          size="xs"
          leftSection={<CheckIcon size={14} />}
          onClick={() => mutation.mutate()}
          loading={mutation.isPending}
          disabled={!canSubmit}
        >
          Log
        </Button>
      </Group>
      {mutation.isError ? (
        <Text size="xs" c="red">
          {(mutation.error as Error).message}
        </Text>
      ) : null}
    </Stack>
  )
}
