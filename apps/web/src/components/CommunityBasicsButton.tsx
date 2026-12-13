import { Button } from '@mantine/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { addCommunityBasics } from '../api/tricks'
import { useCurrentUser } from '../hooks/useCurrentUser'
import { invalidateTrickLibrary } from '../lib/invalidate'
import { StartGuestButton } from './StartGuestButton'

/** Adds the built-in starter set, starting a guest session first if needed. */
export function CommunityBasicsButton() {
  const { data: user } = useCurrentUser()
  const queryClient = useQueryClient()
  const add = useMutation({
    mutationFn: addCommunityBasics,
    meta: { errorTitle: 'Could not add the basics' },
    onSuccess: () => invalidateTrickLibrary(queryClient),
  })
  if (user === null) {
    return (
      <StartGuestButton label="Start with the basics" size="sm" onStarted={() => add.mutate()} />
    )
  }
  return (
    <Button disabled={!user} loading={add.isPending} onClick={() => add.mutate()}>
      Start with the basics
    </Button>
  )
}
