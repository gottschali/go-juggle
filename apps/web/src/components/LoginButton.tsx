import { Button, Divider, type ButtonProps } from '@mantine/core'
import { useDisclosure } from '@mantine/hooks'
import { useCurrentUser } from '../hooks/useCurrentUser'
import { LoginForm } from './lazyForms'
import { LazyModal } from './LazyModal'
import type { LoginMode } from './LoginForm'
import { ModalSuspense } from './ModalSuspense'
import { StartGuestButton } from './StartGuestButton'
import { useTranslation } from 'react-i18next'
import i18next from 'i18next'

/**
 * A button opening the login form in a modal, for pages that work without
 * an account but have more to offer with one. The modal closes by itself
 * once the session exists. With `mode="register"` the form starts on
 * creating an account, for an invitation to sign up rather than back in.
 * Below the form, a quiet way on without either: a guest account, kept in
 * this browser (`StartGuestButton`).
 */
export function LoginButton({
  label = i18next.t('common.logIn'),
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
      <LazyModal
        opened={opened && !me.data}
        onClose={close}
        title={mode === 'register' ? t('account.joinGoJuggle') : t('common.logIn')}
      >
        <ModalSuspense>
          <LoginForm initialMode={mode} />
        </ModalSuspense>
        <Divider my="sm" />
        <StartGuestButton
          label={t('account.continueAsGuest')}
          variant="subtle"
          size="sm"
          onStarted={close}
        />
      </LazyModal>
    </>
  )
}
