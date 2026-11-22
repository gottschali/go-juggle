import { Button, Group, Modal, Text } from '@mantine/core'
import { useState } from 'react'
import type { Trick } from '../api/types'
import type { TrickRow } from '../lib/trickFilter'
import { TrickTable } from './TrickTable'

interface TrickSearchModalProps {
  opened: boolean
  onClose: () => void
  rows: TrickRow[]
  onPick: (trick: Trick) => void
  /**
   * Each pick adds something, so the dialog stays open for more and counts
   * what was added; without it a pick chooses one trick and closes.
   */
  multiple?: boolean
}

/**
 * The trick picker's advanced search: every trick in a filterable, sortable
 * table; clicking one picks it. With `multiple` it stays open until Done,
 * for adding several tricks at once.
 */
export function TrickSearchModal({
  opened,
  onClose,
  rows,
  onPick,
  multiple = false,
}: TrickSearchModalProps) {
  // The tricks picked so far: a second click on one is not another add, and
  // the count is of distinct picks.
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set())
  const close = () => {
    setPicked(new Set())
    onClose()
  }
  return (
    <Modal opened={opened} onClose={close} title="Find a trick" size={1000} returnFocus={false}>
      <TrickTable
        rows={rows}
        defaultSort={{ columnAccessor: 'lastPracticedAt', direction: 'desc' }}
        onPick={(trick) => {
          if (!multiple) {
            onPick(trick)
            close()
          } else if (!picked.has(trick.id)) {
            onPick(trick)
            setPicked((p) => new Set(p).add(trick.id))
          }
        }}
      />
      {multiple ? (
        <Group justify="space-between" mt="sm">
          <Text size="sm" c="dimmed" aria-live="polite">
            {picked.size === 0 ? 'Click a trick to add it' : `${picked.size} added`}
          </Text>
          <Button size="xs" onClick={close}>
            Done
          </Button>
        </Group>
      ) : null}
    </Modal>
  )
}
