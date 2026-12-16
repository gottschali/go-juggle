import { ActionIcon, Button, Tooltip } from '@mantine/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { DoneIcon, UpNextIcon } from '../icons'
import { fetchUpNext, planQueries, putOnUpNext } from '../api/plans'
import { useUpNextPlan } from '../hooks/useUpNextPlan'
import { achievedColor } from '../colors'
import { useTranslation } from 'react-i18next'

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
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const upNext = useUpNextPlan()
  const entriesQuery = useQuery({
    ...planQueries.entries(upNext?.id ?? ''),
    enabled: upNext !== undefined,
  })
  const entries = entriesQuery.data ?? []
  const queued = entries.find((e) => e.kind === 'trick' && e.trickId === trickId)
  const first = entries[0]
  const atFront = queued !== undefined && queued.id === first?.id

  const put = useMutation({
    mutationFn: async () => putOnUpNext(await fetchUpNext(), { kind: 'trick', trickId }),
    meta: {
      errorTitle: t('ui.couldNotPutTrickNameOnUpNext', 'Could not put {{trickName}} on Up next', {
        trickName,
      }),
      startsGuest: true,
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: planQueries.all() }),
  })

  const label = !queued
    ? t('ui.putTrickNameOnTheUpNextQueue', 'Put {{trickName}} on the Up next queue', { trickName })
    : atFront
      ? t('ui.trickNameIsFirstInTheUpNextQueue', '{{trickName}} is first in the Up next queue', {
          trickName,
        })
      : t(
          'ui.trickNameIsQueuedMoveItToTheFrontOfTheUp',
          '{{trickName}} is queued. Move it to the front of the Up next queue',
          { trickName },
        )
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
        {queued ? t('ui.queued', 'Queued') : t('ui.queue', 'Queue')}
      </Button>
    </Tooltip>
  )
}
