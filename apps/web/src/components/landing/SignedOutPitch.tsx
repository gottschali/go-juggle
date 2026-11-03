import { Button, Grid, Paper, Stack, Text, Title } from '@mantine/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { JugglingLoaderSuspense } from '../JugglingLoader'
import { startGuest } from '../../api/auth'
import { invalidateSession } from '../../lib/invalidate'
import { ErrorAlert } from '../ErrorAlert'
import { LoginForm } from '../LoginForm'

/**
 * "Try it now": starts a guest account, so the real page opens with nothing
 * on it yet and everything logged is kept in the account that is made later.
 */
function StartAsGuest() {
  const queryClient = useQueryClient()
  const mutation = useMutation({
    mutationFn: startGuest,
    onSuccess: () => invalidateSession(queryClient),
    meta: { showsError: true },
  })
  return (
    <Paper p="lg" radius="lg">
      <Stack gap="xs" align="flex-start">
        <Title order={4}>Try it now</Title>
        <Text size="sm" c="dimmed">
          Start without an account and log your first catch. It stays in this browser, not backed
          up, until you add an email to keep it.
        </Text>
        <Button onClick={() => mutation.mutate()} loading={mutation.isPending}>
          Start without an account
        </Button>
        <ErrorAlert error={mutation.error} title="Could not start" />
      </Stack>
    </Paper>
  )
}

/**
 * What a page that needs an account shows without one: what it is for,
 * what can be done right away without an account, and a preview with
 * example data, then the form to create one. Takes the place of
 * RequireSession's bare login form (its `signedOut` prop).
 */
export function SignedOutPitch({
  title,
  children,
  actions,
  preview,
  guest = false,
}: {
  title: string
  /** What the page does, in a sentence or two. */
  children: ReactNode
  /** What a visitor can do without an account: links elsewhere. */
  actions?: ReactNode
  /** A picture of the page, filled with example data. */
  preview: ReactNode
  /** Offers to start a guest account at once: for the pages that work for one. */
  guest?: boolean
}) {
  return (
    <Grid>
      <Grid.Col span={{ base: 12, md: 6 }}>
        <Stack gap="md">
          <Stack gap="xs">
            <Title order={3}>{title}</Title>
            <Text>{children}</Text>
            {actions}
          </Stack>
          {guest ? <StartAsGuest /> : null}
          <Paper p="lg" radius="lg">
            <Stack gap="xs">
              <Title order={4}>Keep your own</Title>
              <Text size="sm" c="dimmed">
                A free account stores your tricks and practice, on every device you use.
              </Text>
              <LoginForm />
            </Stack>
          </Paper>
        </Stack>
      </Grid.Col>
      <Grid.Col span={{ base: 12, md: 6 }}>
        <JugglingLoaderSuspense message="Loading preview...">{preview}</JugglingLoaderSuspense>
      </Grid.Col>
    </Grid>
  )
}
