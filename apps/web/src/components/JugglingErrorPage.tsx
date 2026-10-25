import { Badge, Button, Center, Container, Group, Paper, Stack, Text, Title } from '@mantine/core'
import { dangerColor } from '../colors'
import { BackIcon, DashboardIcon, RetryIcon } from '../icons'
import { describeError } from '../lib/errorReport'
import { DroppedBalls } from './DroppedBalls'
import { ErrorReport } from './ErrorReport'

const homeUrl = import.meta.env.BASE_URL

interface JugglingErrorPageProps {
  /** Whatever was thrown: shown as it is, and sent with a report. */
  error: unknown
  /** Try again without reloading (the error boundary resets itself); reloads the page by default. */
  onRetry?: () => void
}

/**
 * The whole page when the app crashed: what was thrown, a way to try again,
 * and a report to email. It stands in for everything, the app's header and
 * navigation too, so its links are plain ones rather than the router's. A
 * URL the app doesn't know is NotFoundPage instead, inside the app.
 */
export function JugglingErrorPage({ error, onRetry }: JugglingErrorPageProps) {
  const { status, summary, details } = describeError(error)
  const canGoBack = window.history.length > 1
  return (
    <Center mih="100vh" p="md">
      <Container size="sm" w="100%">
        <Stack align="center" gap="lg">
          <DroppedBalls />
          <Stack align="center" gap="xs">
            <Badge color={dangerColor}>{status ? `Error ${status}` : 'Error'}</Badge>
            <Title order={1} size="h2" ta="center">
              We dropped the ball.
            </Title>
            <Text c="dimmed" ta="center" maw={420}>
              Something broke mid-juggle. Trying again often helps; if it doesn't, tell us what
              happened.
            </Text>
          </Stack>
          <Group justify="center">
            <Button
              leftSection={<RetryIcon size={18} />}
              onClick={onRetry ?? (() => window.location.reload())}
            >
              Try again
            </Button>
            {canGoBack ? (
              <Button
                variant="default"
                leftSection={<BackIcon size={18} />}
                onClick={() => {
                  // The router follows the URL back on its own; the error
                  // boundary has to be reset to show it again.
                  window.history.back()
                  onRetry?.()
                }}
              >
                Back
              </Button>
            ) : null}
            <Button
              component="a"
              href={homeUrl}
              variant="default"
              leftSection={<DashboardIcon size={18} />}
            >
              Home
            </Button>
          </Group>
          <Paper p="md" w="100%">
            <ErrorReport subject={`Go Juggle error: ${summary}`.slice(0, 120)} details={details} />
          </Paper>
        </Stack>
      </Container>
    </Center>
  )
}
