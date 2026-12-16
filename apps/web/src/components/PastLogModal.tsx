import { Modal, Stack, Text, TextInput } from '@mantine/core'
import { useState } from 'react'
import { fromLocalInput, toLocalInput } from '../lib/practiceSession'
import { LogPracticeForm } from './LogPracticeForm'
import { useTranslation } from 'react-i18next'

/**
 * Logs practice that happened earlier: a session from a paper notebook, a
 * record set before the account existed. Dated by hand and kept out of
 * any session, so a running one is not backdated by accident.
 */
export function PastLogModal({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  const [at, setAt] = useState(() => toLocalInput(new Date().toISOString()))

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={t('logs.addAPastLog', 'Add a past log')}
      size="sm"
    >
      <Stack gap="xs">
        <TextInput
          type="datetime-local"
          size="xs"
          label={t('logs.practiced', 'Practiced')}
          value={at}
          onChange={(e) => setAt(e.currentTarget.value)}
        />
        <Text size="xs" c="dimmed">
          {t('logs.loggedOnItsOwnOutsideAnySession', 'Logged on its own, outside any session.')}
        </Text>
        {at ? (
          <LogPracticeForm sessionId={null} performedAt={fromLocalInput(at).toISOString()} />
        ) : null}
      </Stack>
    </Modal>
  )
}
