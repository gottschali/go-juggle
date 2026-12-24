import { Button, Container, Group, SimpleGrid, Stack, Text, Title } from '@mantine/core'
import { Link } from 'react-router-dom'
import { apps } from '../appRegistry'
import { FromTheBlog } from '../components/blog/FromTheBlog'
import { FeedbackSection } from '../components/FeedbackForm'
import { JugglingLoader } from '../components/JugglingLoader'
import { CommunityLists } from '../components/landing/CommunityLists'
import {
  AboutProjectSection,
  ElsewhereSection,
  ExperimentalSection,
  IntegrationsSection,
  MakerNoteSection,
  OrganizeSection,
  PillarsSection,
  TrainingSection,
  YourWaySection,
} from '../components/landing/LandingSections'
import { TrickOfTheWeek } from '../components/landing/TrickOfTheWeek'
import { TrySiteswap } from '../components/landing/TrySiteswap'
import { YourPractice } from '../components/YourPractice'
import { useCurrentUser } from '../hooks/useCurrentUser'
import { useTranslation } from 'react-i18next'

/** The apps a returning juggler starts from, first on their home. */
const quickApps = ['tricks', 'lists', 'practice-log'].flatMap(
  (id) => apps.find((app) => app.id === id) ?? [],
)

/** What Go Juggle offers, card by card: on the landing page, and still on a guest's home. */
function FeatureSections() {
  return (
    <>
      <PillarsSection />
      <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md">
        <YourWaySection />
        <ExperimentalSection />
      </SimpleGrid>
      <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md">
        <OrganizeSection />
        <TrainingSection />
      </SimpleGrid>
      <IntegrationsSection />
    </>
  )
}

/**
 * The pitch to a first-time visitor: what Go Juggle is, a siteswap to try,
 * this week's trick and the community's lists, what it offers, who makes
 * it, and what it leaves to other sites.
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
          <TrySiteswap />
        </Stack>

        <TrickOfTheWeek />
        <CommunityLists />
        <FeatureSections />
        <MakerNoteSection />
        <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md">
          <AboutProjectSection />
          <ElsewhereSection />
        </SimpleGrid>
        <FromTheBlog />
        <FeedbackSection />
      </Stack>
    </Container>
  )
}

/**
 * A signed-in juggler's start: a welcome and the apps they use most, their
 * practice, then what is new: this week's trick, the lists, the blog. A
 * guest (no name), who has only just started trying things, still sees
 * what else Go Juggle offers.
 */
function SignedInHome({ name }: { name: string | null }) {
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
        <TrickOfTheWeek />
        <TrySiteswap />
        <CommunityLists />
        {name === null ? <FeatureSections /> : null}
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
  if (!me.data) return <LandingPage />
  return <SignedInHome name={me.data.isGuest ? null : me.data.username} />
}
