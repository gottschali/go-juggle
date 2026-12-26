import { Stack } from '@mantine/core'
import { lazy } from 'react'
import { WhenNear } from '../WhenNear'
import { TrySiteswap } from './TrySiteswap'

const TrickOfTheWeek = lazy(() =>
  import('./TrickOfTheWeek').then((m) => ({ default: m.TrickOfTheWeek })),
)
const CommunityLists = lazy(() =>
  import('./CommunityLists').then((m) => ({ default: m.CommunityLists })),
)
const FeatureSections = lazy(() =>
  import('./FeatureSections').then((m) => ({ default: m.FeatureSections })),
)
const LandingClosing = lazy(() =>
  import('./LandingClosing').then((m) => ({ default: m.LandingClosing })),
)

/**
 * The landing page below its opening words: a siteswap to try, this week's
 * trick and the community's lists, what Go Juggle offers, who makes it, and
 * what it leaves to other sites. All but the first are below the fold, and
 * so chunks of their own.
 */
export default function LandingContent() {
  return (
    <Stack gap="xl">
      <TrySiteswap />
      <WhenNear height={260}>{(room) => <TrickOfTheWeek loading={room} />}</WhenNear>
      <WhenNear height={{ base: 900, sm: 520 }}>
        {(room) => <CommunityLists loading={room} />}
      </WhenNear>
      <WhenNear height="100vh">{() => <FeatureSections />}</WhenNear>
      <WhenNear height="100vh">{() => <LandingClosing />}</WhenNear>
    </Stack>
  )
}
