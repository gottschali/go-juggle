import { lazy } from 'react'
import { WhenNear } from '../WhenNear'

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
 * The community's lists, what Go Juggle offers, who makes it, and what it
 * leaves to other sites: the end of the landing page and of a juggler's own
 * home, loaded as it scrolls near.
 */
export function LandingMore() {
  return (
    <>
      <WhenNear height={{ base: 810, sm: 400 }}>
        {(room) => <CommunityLists loading={room} />}
      </WhenNear>
      <WhenNear height={{ base: 2250, sm: 1300 }}>{() => <FeatureSections />}</WhenNear>
      <WhenNear height={{ base: 2450, sm: 1550 }}>{() => <LandingClosing />}</WhenNear>
    </>
  )
}
