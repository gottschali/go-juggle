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
  return (
    <LandingSection
      icon={TrickLibraryIcon}
      title="Organize"
      to="/apps/tricks"
      preview={withPreview ? <OrganizePreview /> : null}
    >
      <List.Item>
        Explore public <SectionLink to="/apps/lists">lists</SectionLink>, such as the Library of
        Juggling, or create your own
      </List.Item>
      <List.Item>
        Create, <SectionLink to={helpHref('tricks', 'copying-a-trick')}>copy</SectionLink> and share{' '}
        <SectionLink to="/apps/tricks">tricks</SectionLink>
      </List.Item>
      <List.Item>
        <SectionLink to={helpHref('tricks', 'searching-and-filtering')}>Filter, search</SectionLink>{' '}
        and <SectionLink to={helpHref('tags')}>tag</SectionLink> your library
      </List.Item>
    </LandingSection>
  )
}

/** The practice log, plans, goals and spaced repetition. */
export function PracticeSection({ withPreview }: SectionProps) {
  return (
    <LandingSection
      icon={PracticeLogIcon}
      title="Practice"
      to="/apps/practice-log"
      preview={withPreview ? <PracticePreview /> : null}
    >
      <List.Item>
        <SectionLink to={helpHref('practice')}>Log</SectionLink> your practice sessions
      </List.Item>
      <List.Item>
        Create <SectionLink to={helpHref('plans')}>training plans and routines</SectionLink> for
        your sessions
      </List.Item>
      <List.Item>
        Work towards your <SectionLink to={helpHref('goals')}>goals</SectionLink>
      </List.Item>
      <List.Item>See your progress over the year</List.Item>
      <List.Item>
        <SectionLink to="/apps/game">Play the Siteswap Game</SectionLink>: juggle siteswaps with
        your keyboard or fingers, no balls needed
      </List.Item>
      <List.Item>
        <SectionLink to={helpHref('plans', 'spaced-repetition')}>Spaced repetition</SectionLink>{' '}
        keeps your whole trick inventory in shape
      </List.Item>
    </LandingSection>
  )
}

/** The siteswap tools. */
export function LearnSection({ withPreview }: SectionProps) {
  return (
    <LandingSection
      icon={SiteswapToolsIcon}
      title="Learn"
      to="/apps/siteswap"
      onward={{ label: 'All siteswap tools', to: '/apps/siteswap' }}
      preview={withPreview ? <LearnPreview /> : null}
    >
      <List.Item>
        See what a pattern is made of with <SectionLink to="/apps/info">Siteswap Info</SectionLink>
      </List.Item>
      <List.Item>
        <SectionLink to="/apps/generator">Generate</SectionLink> patterns from a few constraints
      </List.Item>
      <List.Item>
        <SectionLink to={siteswapInfoHref('531')}>Animate</SectionLink> any pattern
      </List.Item>
      <List.Item>
        Walk its <SectionLink to="/apps/graph">state graph</SectionLink> or{' '}
        <SectionLink to="/apps/transition-grid">transition grid</SectionLink>, or lay it out as{' '}
        <SectionLink to="/apps/cards">juggling cards</SectionLink>
      </List.Item>
    </LandingSection>
  )
}

/** Who makes Go Juggle, and how. */
export function PhilosophySection() {
  return (
    <LandingSection icon={PhilosophyIcon} title="Philosophy" to="/about">
      <List.Item>
        Built <SectionLink to="/about">by a juggler</SectionLink> for other jugglers
      </List.Item>
      <List.Item>
        Respects your <SectionLink to="/privacy">privacy</SectionLink>
      </List.Item>
      <List.Item>
        <SectionLink to="/changelog">Actively developed</SectionLink>, with many new features
        planned
      </List.Item>
      <List.Item>Free to use</List.Item>
      <List.Item>A clean and friendly interface</List.Item>
    </LandingSection>
  )
}

/** A "what's planned" note under one of the things Go Juggle is not, opened on demand. */
function Planned({ children }: { children: ReactNode }) {
  const [opened, { toggle }] = useDisclosure(false)
  return (
    <>
      {' '}
      <Anchor component="button" type="button" size="xs" onClick={toggle} aria-expanded={opened}>
        {opened ? 'Less' : "What's planned"}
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
  return (
    <LandingSection
      icon={ElsewhereIcon}
      title="What it's not"
      intro="Go Juggle does a few things, and points you to the sites that do the rest."
    >
      <List.Item>
        <b>A forum</b>: try the{' '}
        <SectionLink to="https://jugglingedge.com/forum.php">Juggling Edge forum</SectionLink> or{' '}
        <SectionLink to="https://www.reddit.com/r/juggling">r/juggling</SectionLink>
      </List.Item>
      <List.Item>
        <b>Video sharing</b>: Instagram, YouTube and{' '}
        <SectionLink to="https://www.reddit.com/r/juggling">r/juggling</SectionLink> are where
        juggling videos live
        <Planned>
          Some social features are on the way: following friends, sharing your progress, and
          challenging each other.
        </Planned>
      </List.Item>
      <List.Item>
        <b>A records database</b>: that is{' '}
        <SectionLink to="https://www.juggling-records.com">Juggling Records</SectionLink>
        <Planned>
          Go Juggle keeps tracking and logging simple instead, and imports your records from
          Juggling Records. Syncing with it may follow.
        </Planned>
      </List.Item>
      <List.Item>
        <b>A convention calendar</b>: see{' '}
        <SectionLink to="https://juggling-convention.com">juggling-convention.com</SectionLink> or{' '}
        <SectionLink to="https://jugglingedge.com">Juggling Edge</SectionLink>
      </List.Item>
      <List.Item>
        <b>A club directory</b>: see{' '}
        <SectionLink to="https://jugglingmap.org">Juggling Map</SectionLink> or{' '}
        <SectionLink to="https://jugglingedge.com">Juggling Edge</SectionLink>
      </List.Item>
      <List.Item>
        <b>Focused on passing</b>: for that, see{' '}
        <SectionLink to="https://passing.zone">The Passing Zone</SectionLink> or{' '}
        <SectionLink to="https://passist.org">Passist</SectionLink>
      </List.Item>
    </LandingSection>
  )
}
