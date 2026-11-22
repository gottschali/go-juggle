import { ActionIcon, Button, Tooltip } from '@mantine/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { DoneIcon, UpNextIcon } from '../icons'
import { addPlanEntry, fetchUpNext, movePlanEntry, planQueries } from '../api/plans'
import { uuidv7 } from '../lib/uuid'
import { achievedColor } from '../colors'

/**
 * Puts a trick on the "Up next" queue: the undated plan, created on
 * first use. #136's queue needs no table of its own, so queueing a trick
 * is appending to that plan. It knows whether the trick is queued already
 * and says so; clicking it then moves the trick to the front of the queue,
 * to be the next one practised.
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
  // The queue is the undated plan; reading the plans rather than asking
  // for it (`fetchUpNext`) does not create it for someone who never queues.
  const plansQuery = useQuery(planQueries.list())
  const upNext = plansQuery.data?.find((p) => p.scheduledFor === null)
  const entriesQuery = useQuery({
    ...planQueries.entries(upNext?.id ?? ''),
    enabled: upNext !== undefined,
  })
  const entries = entriesQuery.data ?? []
  const queued = entries.find((e) => e.kind === 'trick' && e.trickId === trickId)
  const first = entries[0]
  const atFront = queued !== undefined && queued.id === first?.id

  const put = useMutation({
    mutationFn: async () => {
      if (queued) {
        if (first && !atFront) await movePlanEntry(queued.id, { afterId: null, beforeId: first.id })
        return
      }
      const plan = await fetchUpNext()
      await addPlanEntry(plan.id, { id: uuidv7(), kind: 'trick', trickId })
    },
    meta: { errorTitle: `Could not put ${trickName} on Up next` },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: planQueries.all() }),
  })

  const label = !queued
    ? `Put ${trickName} on the Up next queue`
    : atFront
      ? `${trickName} is first in the Up next queue`
      : `${trickName} is queued. Move it to the front of the Up next queue`
  if (compact) {
    return (
      <Tooltip label={label}>
        <ActionIcon
          color={queued ? achievedColor : undefined}
          aria-label={label}
          onClick={() => put.mutate()}
          loading={put.isPending}
          disabled={atFront}
        >
          {queued ? <DoneIcon size={16} /> : <UpNextIcon size={16} />}
        </ActionIcon>
      </Tooltip>
    )
  }

  return (
    <Tooltip label={label}>
      <Button
        size="xs"
        variant="light"
        leftSection={queued ? <DoneIcon size={14} /> : <UpNextIcon size={14} />}
        onClick={() => {
          if (!atFront) put.mutate()
        }}
        loading={put.isPending}
        // data-disabled rather than disabled: a disabled button gets no
        // hover, so the tooltip saying why would never show. aria-disabled says
        // it to assistive technology, and axe leaves a disabled control's
        // contrast alone.
        data-disabled={atFront ? true : undefined}
        aria-disabled={atFront ? true : undefined}
      >
        {queued ? 'Queued' : 'Queue'}
      </Button>
    </Tooltip>
  )
}
