import { useQuery } from '@tanstack/react-query'
import { listQueries } from '../api/lists'
import { trickQueries } from '../api/tricks'
import type { Trick } from '../api/types'

export function useTrickVisibility(trick: Trick) {
  const containing = useQuery({ ...trickQueries.lists(trick.id), enabled: trick.owned })
  const lists = useQuery({ ...listQueries.list(), enabled: trick.owned })
  const memberships = lists.data?.filter((list) => containing.data?.includes(list.id)) ?? []
  const publicLink = trick.community || memberships.some((list) => list.visibility === 'public')
  const sharedListId = memberships.find((list) => list.visibility === 'shared')?.id
  return {
    publicLink,
    sharedListId,
    error: containing.error ?? lists.error,
    ready: containing.isSuccess && lists.isSuccess && !containing.isFetching && !lists.isFetching,
  }
}
