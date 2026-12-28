import {
  Anchor,
  Box,
  Collapse,
  Group,
  List,
  Paper,
  SimpleGrid,
  Stack,
  Text,
  ThemeIcon,
  Title,
} from '@mantine/core'
import { useDisclosure } from '@mantine/hooks'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import type { ReactNode } from 'react'
import { apiDocsUrl } from '../../api/client'
import { profileQueries } from '../../api/profile'
import {
  AiAssistedIcon,
  AiIntegrationIcon,
  AnimatorIcon,
  ApiDocsIcon,
  AudioCounterIcon,
  ChangelogIcon,
  CodeIcon,
  DownloadIcon,
  FilterIcon,
  GalleryIcon,
  GeneratorIcon,
  GoalIcon,
  GoJuggleIcon,
  KeyboardIcon,
  LocalDeviceIcon,
  LoveIcon,
  MilestoneIcon,
  OfflineIcon,
  OnwardIcon,
  OpenInIcon,
  PendingSyncIcon,
  PlanIcon,
  PlzIcon,
  PracticeLogIcon,
  PrivacyIcon,
  ProfileIcon,
  ProgressionIcon,
  PublicIcon,
  ReviewIcon,
  SearchIcon,
  SiteswapGameIcon,
  SiteswapIcon,
  SmartwatchIcon,
  StreakIcon,
  TagIcon,
  TemplateIcon,
  TimerIcon,
  TransformIcon,
  TrickGraphIcon,
  TrickLibraryIcon,
  TrickListsIcon,
  UpNextIcon,
  UploadIcon,
  VideoTrackerIcon,
  YouTubeIcon,
  InstagramIcon,
  type Icon,
} from '../../icons'
import { helpTopicOf } from '../../lib/help'
import { blogPostHref, helpHref, publicProfileHref } from '../../lib/routes'
import { blogAuthors } from '../../content/blog/authors'
import { HelpPreview } from '../HelpPreview'
import { repoUrl } from '../BuildInfo'
import { BallPropIcon, ClubPropIcon, RingPropIcon } from '../PropIcons'
import { KofiButton } from '../KofiEmbed'
import { UserAvatar } from '../UserAvatar'
import { SectionLink } from './SectionLink'
import { useTranslation, Trans } from 'react-i18next'

/** One thing Go Juggle offers: its icons, what it is, and where to read on. */
interface Feature {
  icons: Icon[]
  label: ReactNode
  /** An in-app path, or an http(s) address opened in a new tab. */
  to?: string
  /** A plain link off the app, such as the API docs the server serves. */
  href?: string
}

/**
 * A feature as a line: its icons, then what it is. The icons share one
 * slot, so every line's text starts in the same place: one icon fills it,
 * two or three sit in it smaller, side by side or as a triangle.
 */
function FeatureLine({ icons, label, to, href }: Feature) {
  const iconSize = icons.length > 1 ? 14 : 22
  return (
    <Group gap="sm" wrap="nowrap" align="center">
      <ThemeIcon size={32} variant="transparent" style={{ flexShrink: 0 }}>
        <Box
          style={{
            display: 'grid',
            gridTemplateColumns: `repeat(${Math.min(icons.length, 2)}, ${iconSize}px)`,
            gap: 2,
            justifyItems: 'center',
          }}
        >
          {icons.map((FeatureIcon, i) => (
            <Box
              key={i}
              component="span"
              display="flex"
              // A third icon sits centred under the first two.
              style={i === 2 ? { gridColumn: '1 / span 2' } : undefined}
            >
              <FeatureIcon size={iconSize} />
            </Box>
          ))}
        </Box>
      </ThemeIcon>
      <Text size="sm">
        {label}
        <FeatureLink to={to} href={href} label={label} />
      </Text>
    </Group>
  )
}

/**
 * Where a feature line leads, as a small arrow after its text: on to an
 * in-app page (previewing a help article on hover), or out to another site
 * in a new tab. Named by the feature, since the arrow alone says nothing.
 */
function FeatureLink({ to, href, label }: { to?: string; href?: string; label: ReactNode }) {
  const target = to ?? href
  if (!target) return null
  const name = typeof label === 'string' ? label : undefined
  const external = /^https?:/.test(target) || Boolean(href)
  const arrow = external ? <OpenInIcon size={14} /> : <OnwardIcon size={14} />
  const link = external ? (
    <Anchor
      href={target}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={name}
      className="no-external-indicator"
      ml={6}
      style={{ verticalAlign: 'middle' }}
    >
      {arrow}
    </Anchor>
  ) : (
    <Anchor
      component={Link}
      to={target}
      aria-label={name}
      ml={6}
      style={{ verticalAlign: 'middle' }}
    >
      {arrow}
    </Anchor>
  )
  return external ? link : <HelpPreview topic={helpTopicOf(target) ?? ''}>{link}</HelpPreview>
}

/** A card of features under its title. */
function FeatureCard({ title, features }: { title: string; features: Feature[] }) {
  return (
    <Paper p="lg" radius="lg">
      <Stack gap="sm">
        <Title order={2} size="h3">
          {title}
        </Title>
        {features.map((feature, i) => (
          <FeatureLine key={i} {...feature} />
        ))}
      </Stack>
    </Paper>
  )
}

/** What Go Juggle is made of: the notebook and the siteswap tools. */
export function PillarsSection() {
  const { t } = useTranslation()
  return (
    <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md">
      <FeatureCard
        title={t('landing.pillars.notebook')}
        features={[
          { icons: [TrickListsIcon], label: t('common.trickLists'), to: '/apps/lists' },
          {
            icons: [TrickLibraryIcon],
            label: t('landing.pillars.organizeLibrary'),
            to: '/apps/tricks',
          },
          {
            icons: [PracticeLogIcon],
            label: t('landing.pillars.logPractice'),
            to: '/apps/practice-log',
          },
        ]}
      />
      <FeatureCard
        title={t('landing.pillars.siteswapTools')}
        features={[
          { icons: [GeneratorIcon], label: t('landing.pillars.generator'), to: '/apps/generator' },
          {
            icons: [TransformIcon],
            label: t('landing.pillars.transformations'),
            to: '/apps/transform',
          },
          {
            icons: [AnimatorIcon],
            label: t('landing.pillars.animation'),
            to: '/apps/pattern-animator',
          },
          { icons: [SiteswapIcon], label: t('landing.pillars.notations'), to: '/apps/info' },
        ]}
      />
    </SimpleGrid>
  )
}

/** Go Juggle from elsewhere: an AI assistant, the API, the command line. */
export function IntegrationsSection() {
  const { t } = useTranslation()
  return (
    <FeatureCard
      title={t('landing.pillars.integrations')}
      features={[
        { icons: [AiIntegrationIcon], label: t('landing.pillars.aiAssistants') },
        { icons: [ApiDocsIcon], label: t('landing.pillars.api'), href: apiDocsUrl },
        {
          icons: [KeyboardIcon],
          label: t('landing.pillars.cli'),
          href: `${repoUrl}/releases/latest`,
        },
      ]}
    />
  )
}

/** The tools still in the lab, and one that is only an idea so far. */
export function ExperimentalSection() {
  const { t } = useTranslation()
  return (
    <FeatureCard
      title={t('landing.experimental.title')}
      features={[
        {
          icons: [VideoTrackerIcon],
          label: t('landing.experimental.videoAnalysis'),
          to: '/apps/video',
        },
        {
          icons: [AudioCounterIcon],
          label: t('landing.experimental.audioTracker'),
          to: '/apps/audio',
        },
        { icons: [SmartwatchIcon], label: t('landing.experimental.smartwatch'), to: '/watch' },
      ]}
    />
  )
}

/** Why Go Juggle exists, in its maker's words, signed with their profile. */
export function MakerNoteSection() {
  const { t } = useTranslation()
  const [maker] = blogAuthors
  return (
    <Paper p="lg" radius="lg">
      <Stack gap="sm" maw={720}>
        <Title order={2} size="h3">
          {t('landing.maker.title')}
        </Title>
        <Text>{t('landing.maker.started')}</Text>
        <Text>{t('landing.maker.agents')}</Text>
        <Text>{t('landing.maker.community')}</Text>
        {maker?.profileUsername ? (
          <MakerSignature username={maker.profileUsername} name={maker.name} />
        ) : null}
      </Stack>
    </Paper>
  )
}

/** The maker's picture (their initials without one) and name, to their profile. */
function MakerSignature({ username, name }: { username: string; name: string }) {
  const { data } = useQuery(profileQueries.public(username))
  return (
    <Group gap="xs">
      <UserAvatar username={username} name={name} src={data?.pictureUrl} size="md" />
      <Anchor component={Link} to={publicProfileHref(username)} fw={500}>
        {name}
      </Anchor>
    </Group>
  )
}

/** The many ways to use it: take the parts you need. */
export function YourWaySection() {
  const { t } = useTranslation()
  return (
    <FeatureCard
      title={t('landing.yourWay.title')}
      features={[
        { icons: [ProgressionIcon], label: t('landing.yourWay.beginnersAdvanced') },
        {
          icons: [BallPropIcon, ClubPropIcon, RingPropIcon],
          label: t('landing.yourWay.favoriteProp'),
        },
        { icons: [LocalDeviceIcon, PendingSyncIcon], label: t('landing.yourWay.devicesSynced') },
        {
          icons: [PrivacyIcon, YouTubeIcon, InstagramIcon],
          label: t('landing.yourWay.privacy'),
          to: '/privacy',
        },
        { icons: [OfflineIcon], label: t('landing.yourWay.offline') },
        { icons: [DownloadIcon], label: t('landing.yourWay.install'), to: helpHref('install') },
      ]}
    />
  )
}

/** Keeping a library: sharing it, finding things again, and seeing it whole. */
export function OrganizeSection() {
  const { t } = useTranslation()
  return (
    <FeatureCard
      title={t('landing.sections.organize')}
      features={[
        {
          icons: [GalleryIcon],
          label: t('landing.organize.videos'),
          to: helpHref('tricks', 'practice-videos'),
        },
        {
          icons: [ProfileIcon, PublicIcon],
          label: t('landing.organize.profile'),
          to: helpHref('tricks', 'community'),
        },
        { icons: [TagIcon, FilterIcon], label: t('landing.organize.advanced') },
        { icons: [UploadIcon, DownloadIcon], label: t('landing.organize.importExport') },
        { icons: [SearchIcon], label: t('landing.organize.find'), to: '/apps/tricks' },
        { icons: [TrickGraphIcon, ProgressionIcon], label: t('landing.organize.graphs') },
        { icons: [PlzIcon], label: t('landing.organize.map'), to: blogPostHref('juggling-map') },
      ]}
    />
  )
}

/** Training: goals, plans, timing and keeping every trick in shape. */
export function TrainingSection() {
  const { t } = useTranslation()
  return (
    <FeatureCard
      title={t('common.practice')}
      features={[
        { icons: [GoalIcon], label: t('landing.training.goals'), to: helpHref('goals') },
        { icons: [MilestoneIcon], label: t('landing.training.badges') },
        {
          icons: [PlanIcon, StreakIcon],
          label: t('landing.training.streak'),
          to: helpHref('plans'),
        },
        { icons: [TimerIcon], label: t('landing.training.endurance'), to: helpHref('practice') },
        { icons: [ProgressionIcon], label: t('landing.training.progress') },
        {
          icons: [UpNextIcon],
          label: t('landing.training.queue'),
          to: helpHref('plans', 'up-next'),
        },
        {
          icons: [ReviewIcon],
          label: t('landing.training.suggests'),
          to: helpHref('plans', 'spaced-repetition'),
        },
        {
          icons: [TemplateIcon],
          label: t('landing.training.templates'),
          to: helpHref('plans', 'routines'),
        },
      ]}
    />
  )
}

/** Who makes Go Juggle and how, and the ways in beside the web app. */
export function AboutProjectSection() {
  const { t } = useTranslation()
  return (
    <FeatureCard
      title={t('landing.about.title')}
      features={[
        { icons: [GoJuggleIcon], label: t('landing.about.free') },
        { icons: [CodeIcon], label: t('landing.about.openSource'), to: repoUrl },
        { icons: [ChangelogIcon], label: t('landing.about.maintained'), to: '/changelog' },
        { icons: [LoveIcon], label: t('landing.about.love'), to: '/about' },
        { icons: [AiAssistedIcon], label: t('landing.about.ai') },
        { icons: [SiteswapGameIcon], label: t('landing.about.game'), to: '/apps/game' },
        { icons: [], label: <KofiButton size="sm" /> },
      ]}
    />
  )
}

/** A "what's planned" note under one of the things Go Juggle is not, opened on demand. */
function Planned({ children }: { children: ReactNode }) {
  const { t } = useTranslation()
  const [opened, { toggle }] = useDisclosure(false)
  return (
    <>
      {' '}
      <Anchor component="button" type="button" size="xs" onClick={toggle} aria-expanded={opened}>
        {opened ? t('common.less') : t('landing.sections.whatsPlanned')}
      </Anchor>
      <Collapse expanded={opened}>
        <Text size="xs" c="dimmed" mt={2}>
          {children}
        </Text>
      </Collapse>
    </>
  )
}

/** What Go Juggle leaves to other sites, and which ones. */
export function ElsewhereSection() {
  const { t } = useTranslation()
  return (
    <Paper p="lg" radius="lg">
      <Stack gap="sm">
        <Title order={2} size="h3">
          {t('landing.sections.whatNot')}
        </Title>
        <List size="sm" spacing={4}>
          <List.Item>
            <Trans i18nKey="landing.sections.forumTryJuggling">
              <b>A forum</b>: try the{' '}
              <SectionLink to="https://jugglingedge.com/forum.php">Juggling Edge forum</SectionLink>{' '}
              or <SectionLink to="https://www.reddit.com/r/juggling">r/juggling</SectionLink>
            </Trans>
          </List.Item>
          <List.Item>
            <Trans i18nKey="landing.sections.videoHostingKeep">
              <b>Video hosting</b>: keep your videos on Instagram or YouTube and link them on your
              tricks; Go Juggle does not host them
            </Trans>
            <Planned>{t('landing.sections.followingFriendsSharing')}</Planned>
          </List.Item>
          <List.Item>
            <Trans i18nKey="landing.sections.recordsDatabaseJuggling">
              <b>A records database</b>:{' '}
              <SectionLink to="https://www.juggling-records.com">Juggling Records</SectionLink>{' '}
              holds the records; Go Juggle imports yours
            </Trans>
            <Planned>{t('landing.sections.syncingMayFollow')}</Planned>
          </List.Item>
          <List.Item>
            <Trans i18nKey="landing.sections.conventionCalendarSee">
              <b>A convention calendar</b>: see{' '}
              <SectionLink to="https://juggling-convention.com">
                juggling-convention.com
              </SectionLink>{' '}
              or <SectionLink to="https://jugglingedge.com">Juggling Edge</SectionLink>
            </Trans>
          </List.Item>
          <List.Item>
            <Trans i18nKey="landing.sections.clubDirectorySee">
              <b>A club directory</b>: see{' '}
              <SectionLink to="https://jugglingmap.org">Juggling Map</SectionLink> or{' '}
              <SectionLink to="https://jugglingedge.com">Juggling Edge</SectionLink>
            </Trans>
          </List.Item>
          <List.Item>
            <Trans i18nKey="landing.sections.focusedPassingSee">
              <b>Focused on passing</b>: for that, see{' '}
              <SectionLink to="https://passing.zone">The Passing Zone</SectionLink> or{' '}
              <SectionLink to="https://passist.org">Passist</SectionLink>
            </Trans>
            <Planned>{t('landing.sections.passingNotationWorks')}</Planned>
          </List.Item>
        </List>
      </Stack>
    </Paper>
  )
}
