import { Button } from '@mantine/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { addCommunityBasics } from '../api/tricks'
import { invalidateTrickLibrary } from '../lib/invalidate'
import { useTranslation } from 'react-i18next'
import { failedText } from '../lib/translationText'

/** Adds the built-in starter set, starting a guest session first if needed. */
export function CommunityBasicsButton() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const add = useMutation({
    mutationFn: addCommunityBasics,
    meta: {
      errorTitle: failedText('add', t('tricks.theBasics')),
      startsGuest: true,
    },
    onSuccess: () => invalidateTrickLibrary(queryClient),
  })
  return (
    <Button loading={add.isPending} onClick={() => add.mutate()}>
      {t('tricks.startBasics')}
    </Button>
  )
}
