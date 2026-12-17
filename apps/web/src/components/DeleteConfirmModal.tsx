import { Button, Group, Modal, Stack, Text } from '@mantine/core'
import { useState, type ReactNode } from 'react'
import { ErrorAlert } from './ErrorAlert'
import { dangerColor } from '../colors'
import { useTranslation } from 'react-i18next'

type ConfirmVerb = 'delete' | 'remove' | 'unpublish'

interface DeleteConfirmModalProps {
  opened: boolean
  onClose: () => void
  /** What's being deleted, as it reads in "Delete <what>?", e.g. "this log". */
  what: string
  title?: string
  /** For taking something off rather than destroying it ("remove"): the title and the button. */
  verb?: ConfirmVerb
  /** Leaves out "This can't be undone", for a change that is easy to take back. */
  reversible?: boolean
  /** Deletes it; the modal closes once this resolves and shows the error if it rejects. */
  onConfirm: () => Promise<unknown>
  /** What will be lost, shown above the buttons. */
  children?: ReactNode
}

/**
 * The one confirmation every delete in the app goes through: names what's
 * going away, says it can't be undone, and waits for the deletion before
 * closing so a failure is shown rather than lost.
 */
export function DeleteConfirmModal({
  opened,
  onClose,
  what,
  title,
  verb = 'delete',
  reversible = false,
  onConfirm,
  children,
}: DeleteConfirmModalProps) {
  const { t } = useTranslation()
  const text = {
    delete: {
      title: () => t('common:confirm.deleteTitle', { what }),
      failed: () => t('common:confirm.couldNot.delete'),
      button: () => t('common:delete'),
    },
    remove: {
      title: () => t('common:confirm.removeTitle', { what }),
      failed: () => t('common:confirm.couldNot.remove'),
      button: () => t('common:remove'),
    },
    unpublish: {
      title: () => t('common:confirm.unpublishTitle', { what }),
      failed: () => t('common:confirm.couldNot.unpublish'),
      button: () => t('common:unpublish'),
    },
  }[verb]
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<unknown>(null)

  const close = () => {
    setError(null)
    onClose()
  }
  const confirm = async () => {
    setPending(true)
    setError(null)
    try {
      await onConfirm()
      close()
    } catch (err) {
      setError(err)
    } finally {
      setPending(false)
    }
  }

  return (
    <Modal opened={opened} onClose={close} title={title ?? text.title()} centered>
      <Stack gap="sm">
        {children}
        {reversible ? null : (
          <Text size="sm" c="dimmed">
            {t('common:confirm.undoWarning')}
          </Text>
        )}
        <ErrorAlert error={error} title={text.failed()} />
        <Group justify="flex-end" gap="xs">
          <Button variant="default" onClick={close}>
            {t('common:confirm.cancel')}
          </Button>
          <Button color={dangerColor} onClick={confirm} loading={pending} data-autofocus>
            {text.button()}
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}
