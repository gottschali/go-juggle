import i18next from 'i18next'
import type { Trick } from '../api/types'
import { FeedbackForm } from './lazyForms'
import { LazyModal } from './LazyModal'
import { ModalSuspense } from './ModalSuspense'

/**
 * FeedbackForm in a dialog: the one feedback dialog, opened from a menu's
 * "Suggest a change or report", or a beta mark's click.
 */
export function FeedbackModal({
  opened,
  onClose,
  title = i18next.t('errors.sendFeedback'),
  trick,
}: {
  opened: boolean
  onClose: () => void
  title?: string
  trick?: Pick<Trick, 'id' | 'name' | 'siteswap'>
}) {
  return (
    <LazyModal opened={opened} title={title} onClose={onClose}>
      <ModalSuspense>
        <FeedbackForm trick={trick} />
      </ModalSuspense>
    </LazyModal>
  )
}
