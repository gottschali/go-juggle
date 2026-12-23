import { Button, Container, Group, SimpleGrid, Stack, Text, Title } from '@mantine/core'
import { Link } from 'react-router-dom'
import { FromTheBlog } from '../components/blog/FromTheBlog'
import { FeedbackSection } from '../components/FeedbackForm'
import { JugglingLoader } from '../components/JugglingLoader'
import {
  ElsewhereSection,
  LearnSection,
  OrganizeSection,
  PhilosophySection,
  PracticeSection,
} from '../components/landing/LandingSections'
import { TrickOfTheWeek } from '../components/landing/TrickOfTheWeek'
import { TrySiteswap } from '../components/landing/TrySiteswap'
import { LoginButton } from '../components/LoginButton'
import { YourPractice } from '../components/YourPractice'
import { useCurrentUser } from '../hooks/useCurrentUser'
import { useTranslation } from 'react-i18next'

/**
 * The pitch to a first-time visitor: what Go Juggle is, what it offers in
 * three sections with a preview each, and what it leaves to other sites.
 * It mounts no tool: the previews are written-out examples.
 */
function LandingPage() {
  const { t } = useTranslation()
  return (
    <Container size="lg">
      <Stack gap="xl">
        <Stack gap="lg" py={{ base: 'md', sm: 'xl' }}>
          <Stack gap={0}>
            <Title order={1} fz={{ base: 40, sm: 56 }} lh={1.1}>
              {t('common.goJuggle')}
            </Title>
            <Text size="lg" c="dimmed">
              {t('landing.home.tagline')}
            </Text>
          </Stack>
          <Text size="lg" maw={720}>
            {t('landing.home.goJuggleSwiss')}
          </Text>
          <Group gap="sm">
            <LoginButton
              label={t('landing.home.createFreeAccount')}
              mode="register"
              size="md"
              variant="filled"
            />
            <Button component={Link} to="/apps/siteswap" size="md" variant="light">
              {t('landing.home.exploreSiteswaps')}
            </Button>
          </Group>
          <TrySiteswap />
        </Stack>

        <TrickOfTheWeek />
        <OrganizeSection withPreview />
        <PracticeSection withPreview />
        <LearnSection withPreview />
        <FromTheBlog />
        <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md">
          <PhilosophySection />
          <ElsewhereSection />
        </SimpleGrid>
        <FeedbackSection />
      </Stack>
    </Container>
  )
}

/** A signed-in juggler's start: their practice first, then the way to everything else. */
function SignedInHome() {
  return (
    <Container size="lg">
      <Stack gap="xl">
        <TrySiteswap />
        <YourPractice />
        <TrickOfTheWeek />
        <SimpleGrid cols={{ base: 1, md: 3 }} spacing="md">
          <OrganizeSection />
          <PracticeSection />
          <LearnSection />
        </SimpleGrid>
        <FromTheBlog />
      </Stack>
    </Container>
  )
}

/** The index route: the landing page signed out, the juggler's own home signed in. */
export function HomePage() {
  const { t } = useTranslation()
  const me = useCurrentUser()
  // Briefly, rather than the pitch flashing up before a returning juggler's home.
  if (me.isLoading) return <JugglingLoader message={t('common.loading')} />
  return me.data ? <SignedInHome /> : <LandingPage />
}
