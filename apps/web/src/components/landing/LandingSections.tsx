import { Anchor, Collapse, List, Text } from '@mantine/core'
import { useDisclosure } from '@mantine/hooks'
import { lazy, type ReactNode } from 'react'
import {
  ElsewhereIcon,
  PhilosophyIcon,
  PracticeLogIcon,
  SiteswapToolsIcon,
  TrickLibraryIcon,
} from '../../icons'
import { helpHref, siteswapInfoHref } from '../../lib/routes'
import { LandingSection, SectionLink } from './LandingSection'
import { useTranslation, Trans } from 'react-i18next'

// The previews are pictures of the tools, not the tools, but they still
// draw with Mantine components and the animator: their own chunk, after
// the text.
const OrganizePreview = lazy(() =>
  import('./LandingPreviews').then((m) => ({ default: m.OrganizePreview })),
)
const PracticePreview = lazy(() =>
  import('./LandingPreviews').then((m) => ({ default: m.PracticePreview })),
)
const LearnPreview = lazy(() =>
  import('./LandingPreviews').then((m) => ({ default: m.LearnPreview })),
)

interface SectionProps {
  /** Show the section's preview beside it (the signed-out landing page does). */
  withPreview?: boolean
}

/** The trick library and lists. */
export function OrganizeSection({ withPreview }: SectionProps) {
  const { t } = useTranslation()
  return (
    <LandingSection
      icon={TrickLibraryIcon}
      title={t('landing.organize', 'Organize')}
      to="/apps/tricks"
      preview={withPreview ? <OrganizePreview /> : null}
    >
      <List.Item>
        <Trans i18nKey="landing.explorePublicListsSuchAsTheLibraryOf">
          Explore public <SectionLink to="/apps/lists">lists</SectionLink>, such as the Library of
          Juggling, or create your own
        </Trans>
      </List.Item>
      <List.Item>
        <Trans i18nKey="landing.createCopyAndShareTricks">
          Create, <SectionLink to={helpHref('tricks', 'copying-a-trick')}>copy</SectionLink> and
          share <SectionLink to="/apps/tricks">tricks</SectionLink>
        </Trans>
      </List.Item>
      <List.Item>
        <Trans i18nKey="landing.filterSearchAndTagYourLibrary">
          <SectionLink to={helpHref('tricks', 'searching-and-filtering')}>
            Filter, search
          </SectionLink>{' '}
          and <SectionLink to={helpHref('tags')}>tag</SectionLink> your library
        </Trans>
      </List.Item>
    </LandingSection>
  )
}

/** The practice log, plans, goals and spaced repetition. */
export function PracticeSection({ withPreview }: SectionProps) {
  const { t } = useTranslation()
  return (
    <LandingSection
      icon={PracticeLogIcon}
      title={t('shared.practice', 'Practice')}
      to="/apps/practice-log"
      preview={withPreview ? <PracticePreview /> : null}
    >
      <List.Item>
        <Trans i18nKey="landing.logYourPracticeSessions">
          <SectionLink to={helpHref('practice')}>Log</SectionLink> your practice sessions
        </Trans>
      </List.Item>
      <List.Item>
        <Trans i18nKey="landing.createTrainingPlansAndRoutinesForYour">
          Create <SectionLink to={helpHref('plans')}>training plans and routines</SectionLink> for
          your sessions
        </Trans>
      </List.Item>
      <List.Item>
        <Trans i18nKey="landing.workTowardsYourGoals">
          Work towards your <SectionLink to={helpHref('goals')}>goals</SectionLink>
        </Trans>
      </List.Item>
      <List.Item>
        {t('landing.seeYourProgressOverTheYear', 'See your progress over the year')}
      </List.Item>
      <List.Item>
        <Trans i18nKey="landing.playTheSiteswapGameJuggleSiteswapsWith">
          <SectionLink to="/apps/game">Play the Siteswap Game</SectionLink>: juggle siteswaps with
          your keyboard or fingers, no balls needed
        </Trans>
      </List.Item>
      <List.Item>
        <Trans i18nKey="landing.spacedRepetitionKeepsYourWholeTrick">
          <SectionLink to={helpHref('plans', 'spaced-repetition')}>Spaced repetition</SectionLink>{' '}
          keeps your whole trick inventory in shape
        </Trans>
      </List.Item>
    </LandingSection>
  )
}

/** The siteswap tools. */
export function LearnSection({ withPreview }: SectionProps) {
  const { t } = useTranslation()
  return (
    <LandingSection
      icon={SiteswapToolsIcon}
      title={t('landing.learn', 'Learn')}
      to="/apps/siteswap"
      onward={{ label: t('landing.allSiteswapTools', 'All siteswap tools'), to: '/apps/siteswap' }}
      preview={withPreview ? <LearnPreview /> : null}
    >
      <List.Item>
        <Trans i18nKey="landing.seeWhatAPatternIsMadeOfWithSiteswapInfo">
          See what a pattern is made of with{' '}
          <SectionLink to="/apps/info">Siteswap Info</SectionLink>
        </Trans>
      </List.Item>
      <List.Item>
        <Trans i18nKey="landing.generatePatternsFromAFewConstraints">
          <SectionLink to="/apps/generator">Generate</SectionLink> patterns from a few constraints
        </Trans>
      </List.Item>
      <List.Item>
        <Trans i18nKey="landing.animateAnyPattern">
          <SectionLink to={siteswapInfoHref('531')}>Animate</SectionLink> any pattern
        </Trans>
      </List.Item>
      <List.Item>
        <Trans i18nKey="landing.walkItsStateGraphOrTransitionGridOrLayIt">
          Walk its <SectionLink to="/apps/graph">state graph</SectionLink> or{' '}
          <SectionLink to="/apps/transition-grid">transition grid</SectionLink>, or lay it out as{' '}
          <SectionLink to="/apps/cards">juggling cards</SectionLink>
        </Trans>
      </List.Item>
    </LandingSection>
  )
}

/** Who makes Go Juggle, and how. */
export function PhilosophySection() {
  const { t } = useTranslation()
  return (
    <LandingSection icon={PhilosophyIcon} title={t('landing.philosophy', 'Philosophy')} to="/about">
      <List.Item>
        <Trans i18nKey="landing.builtByAJugglerForOtherJugglers">
          Built <SectionLink to="/about">by a juggler</SectionLink> for other jugglers
        </Trans>
      </List.Item>
      <List.Item>
        <Trans i18nKey="landing.respectsYourPrivacy">
          Respects your <SectionLink to="/privacy">privacy</SectionLink>
        </Trans>
      </List.Item>
      <List.Item>
        <Trans i18nKey="landing.activelyDevelopedWithManyNewFeatures">
          <SectionLink to="/changelog">Actively developed</SectionLink>, with many new features
          planned
        </Trans>
      </List.Item>
      <List.Item>{t('landing.freeToUse', 'Free to use')}</List.Item>
      <List.Item>
        {t('landing.aCleanAndFriendlyInterface', 'A clean and friendly interface')}
      </List.Item>
    </LandingSection>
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
        {opened ? t('shared.less', 'Less') : t('landing.whatsPlanned', "What's planned")}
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
    <LandingSection
      icon={ElsewhereIcon}
      title={t('landing.whatItsNot', "What it's not")}
      intro={t(
        'landing.goJuggleDoesAFewThingsAndPointsYouToThe',
        'Go Juggle does a few things, and points you to the sites that do the rest.',
      )}
    >
      <List.Item>
        <Trans i18nKey="landing.aForumTryTheJugglingEdgeForumOrRjuggling">
          <b>A forum</b>: try the{' '}
          <SectionLink to="https://jugglingedge.com/forum.php">Juggling Edge forum</SectionLink> or{' '}
          <SectionLink to="https://www.reddit.com/r/juggling">r/juggling</SectionLink>
        </Trans>
      </List.Item>
      <List.Item>
        <Trans i18nKey="landing.videoSharingInstagramYoutubeAndRjuggling">
          <b>Video sharing</b>: Instagram, YouTube and{' '}
          <SectionLink to="https://www.reddit.com/r/juggling">r/juggling</SectionLink> are where
          juggling videos live
        </Trans>
        <Planned>
          {t(
            'landing.someSocialFeaturesAreOnTheWayFollowing',
            'Some social features are on the way: following friends, sharing your progress, and challenging each other.',
          )}
        </Planned>
      </List.Item>
      <List.Item>
        <Trans i18nKey="landing.aRecordsDatabaseThatIsJugglingRecords">
          <b>A records database</b>: that is{' '}
          <SectionLink to="https://www.juggling-records.com">Juggling Records</SectionLink>
        </Trans>
        <Planned>
          {t(
            'landing.goJuggleKeepsTrackingAndLoggingSimple',
            'Go Juggle keeps tracking and logging simple instead, and imports your records from Juggling Records. Syncing with it may follow.',
          )}
        </Planned>
      </List.Item>
      <List.Item>
        <Trans i18nKey="landing.aConventionCalendarSee">
          <b>A convention calendar</b>: see{' '}
          <SectionLink to="https://juggling-convention.com">juggling-convention.com</SectionLink> or{' '}
          <SectionLink to="https://jugglingedge.com">Juggling Edge</SectionLink>
        </Trans>
      </List.Item>
      <List.Item>
        <Trans i18nKey="landing.aClubDirectorySeeJugglingMapOrJuggling">
          <b>A club directory</b>: see{' '}
          <SectionLink to="https://jugglingmap.org">Juggling Map</SectionLink> or{' '}
          <SectionLink to="https://jugglingedge.com">Juggling Edge</SectionLink>
        </Trans>
      </List.Item>
      <List.Item>
        <Trans i18nKey="landing.focusedOnPassingForThatSeeThePassingZone">
          <b>Focused on passing</b>: for that, see{' '}
          <SectionLink to="https://passing.zone">The Passing Zone</SectionLink> or{' '}
          <SectionLink to="https://passist.org">Passist</SectionLink>
        </Trans>
      </List.Item>
    </LandingSection>
  )
}
