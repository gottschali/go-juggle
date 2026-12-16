import { Text } from '@mantine/core'
import { useQueryClient } from '@tanstack/react-query'
import { listQueries } from '../api/lists'
import { trickLabel, trickQueries, unpublishTrick } from '../api/tricks'
import type { Trick } from '../api/types'
import { DeleteConfirmModal } from './DeleteConfirmModal'
import { useTranslation } from 'react-i18next'

/** Returns a community trick to its publisher while its library use allows it. */
export function UnpublishTrickModal({ trick, onClose }: { trick: Trick; onClose: () => void }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()

  return (
    <DeleteConfirmModal
      opened
      verb="Unpublish"
      reversible
      what={`“${trickLabel(trick)}”`}
      onClose={onClose}
      onConfirm={async () => {
        const restored = await unpublishTrick(trick.id)
        queryClient.setQueryData(trickQueries.detail(trick.id).queryKey, restored)
        queryClient.invalidateQueries({ queryKey: trickQueries.all() })
        queryClient.invalidateQueries({ queryKey: listQueries.all() })
      }}
    >
      <Text size="sm">
        {t(
          'trick.youllOwnTheTrickAgainAndItWillLeaveThe',
          'You’ll own the trick again and it will leave the community catalog. This is available while nobody else has it in their library. Publishing it again uses another publication slot.',
        )}
      </Text>
      <Text size="sm">
        {t('trick.itCanStillBeSeenOnListsYouShare', 'It can still be seen on lists you share.')}
      </Text>
    </DeleteConfirmModal>
  )
}
