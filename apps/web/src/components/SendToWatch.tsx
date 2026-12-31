import { Button, Group, Text } from '@mantine/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { deviceQueries } from '../api/devices'
import { planQueries, sendPlanToWatch } from '../api/plans'
import { SmartwatchIcon } from '../icons'
import { ErrorText } from './ErrorAlert'

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })

/**
 * Sends a plan to the juggler's watch and says where it stands: waiting,
 * fetched, or changed since. A watch fetches when its app opens, nothing can
 * push to it. Shows nothing without a connected watch.
 */
export function SendToWatch({ planId }: { planId: string }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const hasDevice = (useQuery(deviceQueries.list()).data?.length ?? 0) > 0
  const watchQuery = planQueries.watch(planId)
  const query = useQuery({ ...watchQuery, enabled: hasDevice })
  const send = useMutation({
    mutationFn: (on: boolean) => sendPlanToWatch(planId, on),
    onSuccess: (state) => queryClient.setQueryData(watchQuery.queryKey, state),
    meta: { showsError: true },
  })
  const state = query.data
  if (!hasDevice || !state) return null
  return (
    <Group gap="xs">
      {state.sentAt ? (
        <>
          <Group gap={6} wrap="nowrap" align="flex-start">
            <SmartwatchIcon size={16} aria-hidden style={{ flexShrink: 0, marginTop: 2 }} />
            <Text size="sm" role="status">
              {!state.fetchedAt
                ? t('watch.plan.waiting')
                : state.changed
                  ? t('watch.plan.changed')
                  : t('watch.plan.fetched', { when: when(state.fetchedAt) })}
            </Text>
          </Group>
          <Button
            size="compact-sm"
            variant="subtle"
            onClick={() => send.mutate(false)}
            loading={send.isPending}
          >
            {t('watch.plan.takeBack')}
          </Button>
        </>
      ) : (
        <Button
          size="xs"
          variant="light"
          leftSection={<SmartwatchIcon size={14} aria-hidden />}
          onClick={() => send.mutate(true)}
          loading={send.isPending}
        >
          {t('watch.plan.send')}
        </Button>
      )}
      <ErrorText error={send.error} />
    </Group>
  )
}
