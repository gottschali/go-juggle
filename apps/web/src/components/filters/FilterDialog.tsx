import { Button, Group, Modal, Stack } from '@mantine/core'
import type { ReactNode } from 'react'
import { ResetIcon } from '../../icons'

interface FilterDialogProps {
  opened: boolean
  onClose: () => void
  title?: string
  /** Puts every filter in the dialog back to "no filter". */
  onReset?: () => void
  /** Greys the reset button out while nothing in the dialog narrows anything. */
  canReset?: boolean
  children: ReactNode
}

/**
 * The shell an advanced filter dialog shares: a titled modal with its
 * options stacked, a reset for all of them, and a way out. The filters
 * apply as they change, so closing the dialog only puts it away.
 */
export function FilterDialog({
  opened,
  onClose,
  title = 'Filters',
  onReset,
  canReset = true,
  children,
}: FilterDialogProps) {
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
              Reset
            </Button>
          ) : null}
          <Button onClick={onClose}>Done</Button>
        </Group>
      </Stack>
    </Modal>
  )
}
