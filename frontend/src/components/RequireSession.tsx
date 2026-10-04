import { Group, Loader, Text } from '@mantine/core'
import type { ReactNode } from 'react'
import { useCurrentUser } from '../hooks/useCurrentUser'
import { LoginForm } from './LoginForm'

/**
 * Gates children on a session: shows a loading state while the session
 * check is in flight, the login form if there's no session, and the
 * children once logged in. Shared by any mini-app that needs auth.
 */
export function RequireSession({ children }: { children: ReactNode }) {
  const meQuery = useCurrentUser()

  if (meQuery.isLoading) {
    return (
      <Group gap="xs">
        <Loader size="sm" />
        <Text size="sm">Checking session...</Text>
      </Group>
    )
  }

  if (!meQuery.data) {
    return <LoginForm />
  }

  return children
}
