import { ActionIcon, Button, Text, Tooltip } from '@mantine/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { DoneIcon, UpNextIcon } from '../icons'
import { errorMessage } from '../api/auth'
import { addPlanEntry, fetchUpNext } from '../api/plans'
import { uuidv7 } from '../lib/uuid'
import { achievedColor, dangerColor } from '../colors'

/**
 * Puts a trick on the "Up next" queue: the undated plan, created on
 * first use. #136's queue needs no table of its own, so queueing a trick
 * is appending to that plan (docs/adr/0002).
 */
export function AddToUpNextButton({
  trickId,
  trickName,
  compact = false,
}: {
  trickId: string
  trickName: string
  /** An icon only, for a row of suggestions rather than a page's actions. */
  compact?: boolean
}) {
  const queryClient = useQueryClient()
  const [added, setAdded] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const add = useMutation({
    mutationFn: async () => {
      const plan = await fetchUpNext()
      return addPlanEntry(plan.id, { id: uuidv7(), kind: 'trick', trickId })
    },
    onSuccess: (entry) => {
      setAdded(true)
      setError(null)
      queryClient.invalidateQueries({ queryKey: ['practice-plans'] })
      queryClient.invalidateQueries({ queryKey: ['plan-entries'] })
      return entry
    },
    onError: async (err) => setError(await errorMessage(err)),
  })

  const label = added ? `${trickName} is up next` : `Put ${trickName} on the Up next queue`
  if (compact) {
    return (
      <Tooltip label={error ?? label}>
        <ActionIcon
          variant="subtle"
          color={added ? achievedColor : error ? dangerColor : undefined}
          aria-label={label}
          onClick={() => add.mutate()}
          loading={add.isPending}
          disabled={added}
        >
          {added ? <DoneIcon size={16} /> : <UpNextIcon size={16} />}
        </ActionIcon>
      </Tooltip>
    )
  }

  return (
    <Tooltip
      label={error ?? 'The plan of your next session, which you can reorder and give targets'}
    >
      <Button
        size="xs"
        variant="light"
        color={error ? dangerColor : undefined}
        leftSection={added ? <DoneIcon size={14} /> : <UpNextIcon size={14} />}
        onClick={() => add.mutate()}
        loading={add.isPending}
        disabled={added}
      >
        <Text size="xs">{added ? 'Up next' : 'Practise next'}</Text>
      </Button>
    </Tooltip>
  )
}
