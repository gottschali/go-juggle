import { Anchor, Container, Stack, Text, Title } from '@mantine/core'
import { Link, useLocation } from 'react-router-dom'

interface MiniAppPageProps {
  title: string
  description: string
  /** The app's own page, such as /apps/lists. */
  to: string
  children: React.ReactNode
}

/**
 * A mini app's page: its title and description above the app. On one of
 * the app's sub-pages (a list, a trick, a session) the title links back to
 * the app's own page.
 */
export function MiniAppPage({ title, description, to, children }: MiniAppPageProps) {
  const onSubPage = useLocation().pathname.replace(/\/$/, '') !== to
  return (
    <Container size="lg">
      <Stack gap="md">
        <div>
          <Title order={2}>
            {onSubPage ? (
              <Anchor component={Link} to={to} inherit c="inherit" underline="hover">
                {title}
              </Anchor>
            ) : (
              title
            )}
          </Title>
          {description && (
            <Text c="dimmed" size="sm">
              {description}
            </Text>
          )}
        </div>
        {children}
      </Stack>
    </Container>
  )
}
