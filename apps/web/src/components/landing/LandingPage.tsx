import { Button, Container, Group, Stack, Text, Title } from '@mantine/core'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

/**
 * The pitch to a first-time visitor: what Go Juggle is, then the rest of the
 * page as `children`. Prerendered (src/prerender.tsx), so it paints before
 * the app's code has arrived.
 */
export function LandingPage({ children }: { children?: ReactNode }) {
  const { t } = useTranslation()
  return (
    <Container size="lg">
      <Stack gap="lg" py={{ base: 'md', sm: 'xl' }}>
        <Stack gap={0}>
          <Title order={1} fz={{ base: 40, sm: 56 }} lh={1.1}>
            {t('common.goJuggle')}
          </Title>
          <Text size="lg" c="dimmed">
            {t('common.tagline')}
          </Text>
        </Stack>
        <Text size="lg" maw={720}>
          {t('landing.home.goJuggleSwiss')}
        </Text>
        <Group gap="sm">
          <Button component={Link} to="/apps/lists" size="md" variant="light">
            {t('landing.home.exploreTricksLists')}
          </Button>
          <Button component={Link} to="/apps/siteswap" size="md" variant="light">
            {t('landing.home.exploreSiteswaps')}
          </Button>
        </Group>
        {children}
      </Stack>
    </Container>
  )
}
