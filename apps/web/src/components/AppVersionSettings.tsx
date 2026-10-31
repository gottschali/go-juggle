import { Anchor, Button, Group, Paper, Stack, Text, Title } from '@mantine/core'
import { Link } from 'react-router-dom'
import { useMutation } from '@tanstack/react-query'
import { ResetIcon } from '../icons'
import { applyUpdate, checkForUpdate, type UpdateCheck } from '../lib/appUpdate'
import { BuildInfo } from './BuildInfo'
import { staticPages } from '../lib/routes'
import { dangerColor } from '../colors'
import { errorMessage } from '../api/auth'

const messages: Record<UpdateCheck, string> = {
  available: 'A newer version is ready. Reloading into it...',
  current: "You're on the newest version.",
  'no-service-worker':
    'This page is not cached for offline use, so it always loads the newest version.',
}

/**
 * The app's version, and a button to fetch a newer one now rather than
 * whenever the browser would next look. An installed app keeps running
 * the version it has cached until then.
 */
export function AppVersionSettings() {
  const check = useMutation({
    mutationFn: checkForUpdate,
    // Asked for explicitly, so switch to the new version right away.
    onSuccess: (result) => {
      if (result === 'available') void applyUpdate()
    },
  })

  return (
    <Paper p="md" radius="md">
      <Stack gap="sm">
        <Title order={5}>App</Title>
        <Group gap="sm" justify="space-between" wrap="wrap">
          <BuildInfo />
          <Button
            size="xs"
            variant="light"
            leftSection={<ResetIcon size={14} />}
            onClick={() => check.mutate()}
            loading={check.isPending}
          >
            Check for updates
          </Button>
        </Group>
        {check.data ? (
          <Text size="xs" c="dimmed" data-testid="update-check-result">
            {messages[check.data]}
          </Text>
        ) : null}
        {check.isError ? (
          <Text size="xs" c={dangerColor}>
            Could not check for updates: {errorMessage(check.error)}
          </Text>
        ) : null}
        <Group gap="sm">
          {staticPages.map((p) => (
            <Anchor key={p.to} component={Link} to={p.to} size="sm">
              {p.label}
            </Anchor>
          ))}
        </Group>
      </Stack>
    </Paper>
  )
}
