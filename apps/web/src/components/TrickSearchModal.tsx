import { Modal } from '@mantine/core'
import type { Trick } from '../api/types'
import type { TrickRow } from '../lib/trickFilter'
import { TrickTable } from './TrickTable'
import { useIsMobile } from '../hooks/useIsMobile'

interface TrickSearchModalProps {
  opened: boolean
  onClose: () => void
  rows: TrickRow[]
  onPick: (trick: Trick) => void
}

/** The trick picker's advanced search: every trick in a filterable, sortable table; clicking one picks it. */
export function TrickSearchModal({ opened, onClose, rows, onPick }: TrickSearchModalProps) {
  // Too much to fit a centered box on a phone: full screen there.
  const fullScreen = useIsMobile()
  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title="Find a trick"
      size={1000}
      returnFocus={false}
      fullScreen={fullScreen}
    >
      <TrickTable
        rows={rows}
        defaultSort={{ columnAccessor: 'lastPracticedAt', direction: 'desc' }}
        onPick={(trick) => {
          onPick(trick)
          onClose()
        }}
      />
    </Modal>
  )
}
