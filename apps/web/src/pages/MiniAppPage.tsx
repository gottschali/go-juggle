import { Anchor, Container, Stack, Text, Title } from '@mantine/core'
import { Link, useLocation } from 'react-router-dom'
import classes from './MiniAppPage.module.css'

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
 * the app's own page, and the description is left out.
 */
export function MiniAppPage({ title, description, to, children }: MiniAppPageProps) {
  const onSubPage = useLocation().pathname.replace(/\/$/, '') !== to
  return (
    <Container size="lg">
      <Stack gap="md">
        <div>
          <Title order={2}>
            {onSubPage ? (
              // The heading's font through style props, not `inherit`: the theme
              // gives an inherit Anchor the solid underline of a link in a sentence.
              <Anchor
                component={Link}
                to={to}
                fz="inherit"
                fw="inherit"
                lh="inherit"
                c="inherit"
                className={classes.backLink}
              >
                {title}
              </Anchor>
            ) : (
              title
            )}
          </Title>
          {/* What the app is for is said on its own page; a trick, a list or a session is the topic of its page. */}
          {description && !onSubPage && (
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
