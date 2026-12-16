import { Button, Center, Container, Group, Paper, Stack, Text, Title } from '@mantine/core'
import { BackIcon, DashboardIcon, RetryIcon } from '../icons'
import { describeError } from '../lib/errorReport'
import { DroppedBalls } from './DroppedBalls'
import { ErrorReport } from './ErrorReport'
import { useTranslation } from 'react-i18next'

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
  const { t } = useTranslation()
  const { status, summary, details } = describeError(error)
  const canGoBack = window.history.length > 1
  return (
    <Center mih="100vh" p="md">
      <Container size="sm" w="100%">
        <Stack align="center" gap="lg">
          <DroppedBalls />
          <Stack align="center" gap="xs">
            <Title order={1} size="h2" ta="center">
              {t('errors.weDroppedTheBall', 'We dropped the ball.')}
            </Title>
            <Text c="dimmed" ta="center" maw={420}>
              {status
                ? t(
                    'errors.jugglingErrorWithStatus',
                    'Something broke mid-juggle (error {{status}}). Trying again often helps; if it doesn’t, tell us what happened.',
                    { status },
                  )
                : t(
                    'errors.jugglingErrorWithoutStatus',
                    'Something broke mid-juggle. Trying again often helps; if it doesn’t, tell us what happened.',
                  )}
            </Text>
          </Stack>
          <Group justify="center">
            <Button
              leftSection={<RetryIcon size={18} />}
              onClick={onRetry ?? (() => window.location.reload())}
            >
              {t('errors.tryAgain', 'Try again')}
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
                {t('common:back', 'Back')}
              </Button>
            ) : null}
            <Button
              component="a"
              href={homeUrl}
              variant="default"
              leftSection={<DashboardIcon size={18} />}
            >
              {t('shared.home', 'Home')}
            </Button>
          </Group>
          <Paper p="md" w="100%">
            <ErrorReport
              subject={t('errors.goJuggleErrorSummary', 'Go Juggle error: {{summary}}', {
                summary,
              }).slice(0, 120)}
              details={details}
            />
          </Paper>
        </Stack>
      </Container>
    </Center>
  )
}
