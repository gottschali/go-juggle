import { useQuery } from '@tanstack/react-query'
import { defaultCommunityFilters, trickQueries } from '../api/tricks'

/** Offers readable library and list tricks, plus a small page of popular community tricks. */
export function useReadableTrickOptions(ownedOnly = false) {
  const readable = useQuery(trickQueries.readable()).data
  const popular = useQuery({
    ...trickQueries.community({ ...defaultCommunityFilters, pageSize: 12 }),
    enabled: !ownedOnly,
  }).data
  const tricks = new Map(readable?.map((trick) => [trick.id, trick]))
  if (ownedOnly) return [...tricks.values()].filter((trick) => trick.owned)
  for (const { trick, archived } of popular?.tricks ?? []) {
    if (!archived && !tricks.has(trick.id)) tricks.set(trick.id, trick)
  }
  return [...tricks.values()]
}
