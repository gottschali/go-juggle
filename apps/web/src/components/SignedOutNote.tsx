import { Group, Text } from '@mantine/core'
import { useCurrentUser } from '../hooks/useCurrentUser'
import { LoginButton } from './LoginButton'
import { useTranslation } from 'react-i18next'

/**
 * The line a page of the user's own data (the trick library, the practice
 * log) shows signed out, where it used to ask for an account first (#446):
 * the page works as it is, the first thing added starts a guest account to
 * keep it, and someone with an account logs in from here. Shows nothing
 * signed in, guest or not, nor while the session check is under way.
 */
export function SignedOutNote() {
  const { t } = useTranslation()
  const me = useCurrentUser()
  if (me.data !== null) return null
  return (
    <Group gap="xs" justify="space-between">
      <Text size="sm" c="dimmed">
        {t(
          'ui.noAccountNeededWhatYouAddStaysInThis',
          'No account needed: what you add stays in this browser until you add an email.',
        )}
      </Text>
      <LoginButton variant="subtle" />
    </Group>
  )
}
