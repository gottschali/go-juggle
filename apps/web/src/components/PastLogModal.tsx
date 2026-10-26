import { Modal, Stack, Text } from '@mantine/core'
import { DateTimePicker } from '@mantine/dates'
import { useState } from 'react'
import { fromLocalInput, toLocalInput } from '../lib/practiceSession'
import { LogPracticeForm } from './LogPracticeForm'

/**
 * Logs practice that happened earlier: a session from a paper notebook, a
 * record set before the account existed. Dated by hand and kept out of
 * any session, so a running one is not backdated by accident.
 */
export function PastLogModal({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const [at, setAt] = useState(() => toLocalInput(new Date().toISOString()))

  return (
    <Modal opened={opened} onClose={onClose} title="Add a past log" size="sm">
      <Stack gap="xs">
        <DateTimePicker size="xs" label="Practiced" value={at} onChange={(v) => setAt(v ?? '')} />
        <Text size="xs" c="dimmed">
          Logged on its own, outside any session.
        </Text>
        {at ? (
          <LogPracticeForm sessionId={null} performedAt={fromLocalInput(at).toISOString()} />
        ) : null}
      </Stack>
    </Modal>
  )
}
