import { Box, Button, Container, Group, Stack, Title } from '@mantine/core'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { apps } from '../appRegistry'
import { LandingMore } from '../components/landing/LandingMore'
import { TrickOfTheWeek } from '../components/landing/TrickOfTheWeek'
import { TrySiteswap } from '../components/landing/TrySiteswap'
import { YourPractice } from '../components/YourPractice'

/** The apps a returning juggler starts from, first on their home. */
const quickApps = ['tricks', 'lists', 'practice-log'].flatMap(
  (id) => apps.find((app) => app.id === id) ?? [],
)

/**
 * A signed-in juggler's start: a welcome and the apps they use most, their
 * practice, this week's trick and a siteswap to try. Below it is the rest of
 * the landing page, which they no longer get: the community's lists, what else
 * Go Juggle offers, who makes it, the blog and the feedback form. A guest has
 * no name.
 */
export default function SignedInHome({ name }: { name: string | null }) {
  const { t } = useTranslation()
  return (
    <Container size="lg">
      <Stack gap="xl">
        <Stack gap="sm" pt={{ base: 'xs', sm: 'md' }}>
          <Title order={2}>
            {name ? t('landing.home.welcomeBack', { name }) : t('landing.home.welcomeBackGuest')}
          </Title>
          <Group gap="xs">
            {quickApps.map((app) => (
              <Button
                key={app.id}
                component={Link}
                to={app.to}
                variant="light"
                leftSection={<app.Icon size={16} />}
              >
                {app.label}
              </Button>
            ))}
          </Group>
        </Stack>
        <YourPractice />
        <TrickOfTheWeek loading={<Box mih={260} />} />
        <TrySiteswap />
        <LandingMore />
      </Stack>
    </Container>
  )
}
