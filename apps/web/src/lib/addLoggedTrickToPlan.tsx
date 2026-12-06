import { Button } from '@mantine/core'
import type { QueryClient } from '@tanstack/react-query'
import { addPlanEntry, planQueries } from '../api/plans'
import type { PlanEntry } from '../api/types'
import { notifyFailure } from './notify'
import { uuidv7 } from './uuid'

export function planIncludesTrick(entries: PlanEntry[], trickId: string) {
  return entries.some((entry) => entry.trickId === trickId)
}

export async function addLoggedTrickToPlan(
  queryClient: QueryClient,
  sessionId: string,
  trickId: string,
) {
  const query = planQueries.entries(sessionId)
  const entries = await queryClient.fetchQuery(query)
  if (!planIncludesTrick(entries, trickId)) {
    await addPlanEntry(sessionId, { id: uuidv7(), kind: 'trick', trickId })
    await queryClient.invalidateQueries({ queryKey: query.queryKey })
  }
}

export async function offerLoggedTrickForPlan(
  queryClient: QueryClient,
  sessionId: string,
  trickId: string,
  label?: string,
) {
  // Plans are online-only. A failed lookup must not affect the saved log.
  const entries = await queryClient
    .fetchQuery({ ...planQueries.entries(sessionId), retry: false })
    .catch(() => null)
  if (!entries || planIncludesTrick(entries, trickId)) return

  const toasts = await import('@mantine/notifications')
  const id = `off-plan:${sessionId}:${trickId}`
  let adding = false
  toasts.notifications.show({
    id,
    title: label ? `Logged ${label}` : 'Practice logged',
    autoClose: 12_000,
    message: (
      <Button
        size="md"
        variant="light"
        onClick={async () => {
          if (adding) return
          adding = true
          try {
            await addLoggedTrickToPlan(queryClient, sessionId, trickId)
            toasts.notifications.hide(id)
          } catch (error) {
            void notifyFailure(error, 'Could not add trick to session plan')
          } finally {
            adding = false
          }
        }}
      >
        Add to session plan
      </Button>
    ),
  })
}
