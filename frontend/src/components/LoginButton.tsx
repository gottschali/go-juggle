import { Button, Modal, type ButtonProps } from '@mantine/core'
import { useState } from 'react'
import { useCurrentUser } from '../hooks/useCurrentUser'
import { LoginForm } from './LoginForm'

/**
 * A button opening the login form in a modal, for pages that work without
 * an account but have more to offer with one. The modal closes by itself
 * once the session exists.
 */
export function LoginButton({ label = 'Log in', ...props }: { label?: string } & ButtonProps) {
  const me = useCurrentUser()
  const [opened, setOpened] = useState(false)
  return (
    <>
      <Button size="xs" variant="light" {...props} onClick={() => setOpened(true)}>
        {label}
      </Button>
      <Modal opened={opened && !me.data} onClose={() => setOpened(false)} title="Log in">
        <LoginForm />
      </Modal>
    </>
  )
}
