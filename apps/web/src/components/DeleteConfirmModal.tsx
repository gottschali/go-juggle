import { Alert, Button, Group, Modal, Stack, Text } from '@mantine/core'
import { useState, type ReactNode } from 'react'
import { errorMessage } from '../api/auth'
import { dangerColor } from '../colors'

interface DeleteConfirmModalProps {
  opened: boolean
  onClose: () => void
  /** What's being deleted, as it reads in "Delete <what>?", e.g. "this log". */
  what: string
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
  onConfirm,
  children,
}: DeleteConfirmModalProps) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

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
      setError(await errorMessage(err))
    } finally {
      setPending(false)
    }
  }

  return (
    <Modal opened={opened} onClose={close} title={`Delete ${what}?`} centered>
      <Stack gap="sm">
        {children}
        <Text size="sm" c="dimmed">
          This can't be undone.
        </Text>
        {error ? (
          <Alert color={dangerColor} title="Could not delete">
            {error}
          </Alert>
        ) : null}
        <Group justify="flex-end" gap="xs">
          <Button variant="default" onClick={close}>
            Cancel
          </Button>
          <Button color={dangerColor} onClick={confirm} loading={pending} data-autofocus>
            Delete
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}
