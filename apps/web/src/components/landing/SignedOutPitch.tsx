import { Grid, Paper, Stack, Text, Title } from '@mantine/core'
import type { ReactNode } from 'react'
import { JugglingLoaderSuspense } from '../JugglingLoader'
import { LoginForm } from '../LoginForm'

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
}: {
  title: string
  /** What the page does, in a sentence or two. */
  children: ReactNode
  /** What a visitor can do without an account: links elsewhere. */
  actions?: ReactNode
  /** A picture of the page, filled with example data. */
  preview: ReactNode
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
