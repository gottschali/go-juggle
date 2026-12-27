import { Modal, type ModalProps } from '@mantine/core'
import { useLazyOpen } from '../hooks/useLazyOpen'

/** A Modal that mounts when it first opens: for one a header or many rows hold. */
export function LazyModal({ opened: wanted, ...props }: ModalProps) {
  const { mounted, opened } = useLazyOpen(wanted)
  return mounted ? <Modal opened={opened} {...props} /> : null
}
