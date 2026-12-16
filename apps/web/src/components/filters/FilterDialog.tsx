import { Button, Group, Modal, Stack } from '@mantine/core'
import type { ReactNode } from 'react'
import { ResetIcon } from '../../icons'
import { useTranslation } from 'react-i18next'
import i18next from 'i18next'

interface FilterDialogProps {
  opened: boolean
  onClose: () => void
  title?: string
  /** Puts every filter in the dialog back to "no filter". */
  onReset?: () => void
  /** Greys the reset button out while nothing in the dialog narrows anything. */
  canReset?: boolean
  /**
   * For filters that are saved rather than applied as they change (a
   * session's constraints): Done runs this, and closing otherwise discards.
   */
  onDone?: () => void
  doneLoading?: boolean
  children: ReactNode
}

/**
 * The shell an advanced filter dialog shares: a titled modal with its
 * options stacked, a reset for all of them, and a way out. The filters
 * apply as they change, so closing the dialog only puts it away, unless
 * onDone saves them instead.
 */
export function FilterDialog({
  opened,
  onClose,
  title = i18next.t('shared.filters', 'Filters'),
  onReset,
  canReset = true,
  onDone,
  doneLoading = false,
  children,
}: FilterDialogProps) {
  const { t } = useTranslation()
  return (
    <Modal opened={opened} onClose={onClose} title={title} size="lg">
      <Stack gap="lg">
        {children}
        {/* Pinned to the bottom, so Done is in reach however long the dialog runs. */}
        <Group
          justify={onReset ? 'space-between' : 'flex-end'}
          pos="sticky"
          bottom={0}
          py="sm"
          bg="var(--mantine-color-body)"
          style={{ zIndex: 1, borderTop: '1px solid var(--mantine-color-default-border)' }}
        >
          {onReset ? (
            <Button
              variant="subtle"
              leftSection={<ResetIcon size={14} />}
              onClick={onReset}
              disabled={!canReset}
            >
              {t('shared.reset', 'Reset')}
            </Button>
          ) : null}
          <Button onClick={onDone ?? onClose} loading={doneLoading}>
            {t('common:done', 'Done')}
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}
