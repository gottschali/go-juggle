import { Container, Stack, Text, Title } from '@mantine/core'
import { useTranslation } from 'react-i18next'
import { useLocation } from 'react-router-dom'
import { JugglingLoaderSuspense } from '../components/JugglingLoader'

interface MiniAppPageProps {
  title: string
  description: string
  /** The app's own page, such as /apps/lists. */
  to: string
  children: React.ReactNode
}

/**
 * A mini app's page: its title and description above the app. On one of
 * the app's sub-pages (a list, a trick, a session) both are left out: the
 * header carries the app's name, as the way back to its own page. They show
 * while the app's own code is still on its way.
 */
export function MiniAppPage({ title, description, to, children }: MiniAppPageProps) {
  const { t } = useTranslation()
  const onSubPage = useLocation().pathname.replace(/\/$/, '') !== to
  return (
    <Container size="lg">
      <Stack gap="md">
        {/* On a sub-page (a list, a trick, a session) the header names the app and links back to
            it, and the record's own title comes first; the app's own page keeps its title. */}
        {onSubPage ? null : (
          <div>
            <Title order={2}>{title}</Title>
            {description && (
              <Text c="dimmed" size="sm">
                {description}
              </Text>
            )}
          </div>
        )}
        <JugglingLoaderSuspense message={t('common.loading')}>{children}</JugglingLoaderSuspense>
      </Stack>
    </Container>
  )
}
