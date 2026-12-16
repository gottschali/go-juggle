import { Button } from '@mantine/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { addCommunityBasics } from '../api/tricks'
import { invalidateTrickLibrary } from '../lib/invalidate'
import { useTranslation } from 'react-i18next'

/** Adds the built-in starter set, starting a guest session first if needed. */
export function CommunityBasicsButton() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const add = useMutation({
    mutationFn: addCommunityBasics,
    meta: {
      errorTitle: t('community.couldNotAddTheBasics', 'Could not add the basics'),
      startsGuest: true,
    },
    onSuccess: () => invalidateTrickLibrary(queryClient),
  })
  return (
    <Button loading={add.isPending} onClick={() => add.mutate()}>
      {t('community.startWithTheBasics', 'Start with the basics')}
    </Button>
  )
}
