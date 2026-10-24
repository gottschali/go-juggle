import { Group, Loader, Text } from '@mantine/core'
import type { ReactNode } from 'react'
import { useCurrentUser } from '../hooks/useCurrentUser'
import { LoginForm } from './LoginForm'

/**
 * Gates children on a session: shows a loading state while the session
 * check is in flight, the login form if there's no session (or
 * `signedOut` instead, such as a SignedOutPitch saying what the page is
 * for), and the children once logged in. Shared by any mini-app that
 * needs auth.
 */
export function RequireSession({
  children,
  signedOut,
}: {
  children: ReactNode
  signedOut?: ReactNode
}) {
  const meQuery = useCurrentUser()

  if (meQuery.isLoading) {
    return (
      <Group gap="xs">
        <Loader />
        <Text size="sm">Checking session...</Text>
      </Group>
    )
  }

  if (!meQuery.data) {
    return signedOut ?? <LoginForm />
  }

  return children
}
