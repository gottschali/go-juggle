import { Group, Loader, Text } from '@mantine/core'
import type { ReactNode } from 'react'
import { useCurrentUser } from '../hooks/useCurrentUser'
import { LoginForm } from './LoginForm'
import { useTranslation } from 'react-i18next'

/**
 * Gates children on a session: shows a loading state while the session
 * check is in flight, the login form if there's no session (or
 * `signedOut` instead), and the children once logged in. Shared by any mini-app that
 * needs auth.
 */
export function RequireSession({
  children,
  signedOut,
}: {
  children: ReactNode
  signedOut?: ReactNode
}) {
  const { t } = useTranslation()
  const meQuery = useCurrentUser()

  if (meQuery.isLoading) {
    return (
      <Group gap="xs">
        <Loader />
        <Text size="sm">{t('logs.checkingSession', 'Checking session...')}</Text>
      </Group>
    )
  }

  if (!meQuery.data) {
    return signedOut ?? <LoginForm />
  }

  return children
}
