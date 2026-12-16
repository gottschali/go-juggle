import { Button, Modal, type ButtonProps } from '@mantine/core'
import { useDisclosure } from '@mantine/hooks'
import { useCurrentUser } from '../hooks/useCurrentUser'
import { LoginForm, type LoginMode } from './LoginForm'
import { useTranslation } from 'react-i18next'
import i18next from 'i18next'

/**
 * A button opening the login form in a modal, for pages that work without
 * an account but have more to offer with one. The modal closes by itself
 * once the session exists. With `mode="register"` the form starts on
 * creating an account, for an invitation to sign up rather than back in.
 */
export function LoginButton({
  label = i18next.t('shared.logIn', 'Log in'),
  mode = 'login',
  ...props
}: { label?: string; mode?: LoginMode } & ButtonProps) {
  const { t } = useTranslation()
  const me = useCurrentUser()
  const [opened, { open, close }] = useDisclosure(false)
  return (
    <>
      <Button size="xs" variant="light" {...props} onClick={open}>
        {label}
      </Button>
      <Modal
        opened={opened && !me.data}
        onClose={close}
        title={
          mode === 'register'
            ? t('logs.joinGoJuggle', 'Join Go Juggle')
            : t('shared.logIn', 'Log in')
        }
      >
        <LoginForm initialMode={mode} />
      </Modal>
    </>
  )
}
