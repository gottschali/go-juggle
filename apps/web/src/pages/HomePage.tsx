import { Box } from '@mantine/core'
import { lazy, Suspense } from 'react'
import { useTranslation } from 'react-i18next'
import { JugglingLoader, JugglingLoaderSuspense } from '../components/JugglingLoader'
import { LandingPage } from '../components/landing/LandingPage'
import { useCurrentUser } from '../hooks/useCurrentUser'
import { importLandingContent, loadOnce } from './lazyPages'

// The home page is in the entry chunk, which every page loads, so it holds
// only what the landing page shows first. The rest, and a juggler's own
// home, bring the animator and the cards along in chunks of their own.
const LandingContent = lazy(() => loadOnce(importLandingContent))
const SignedInHome = lazy(() => import('./SignedInHome'))

/** The index route: the landing page signed out, the juggler's own home signed in. */
export function HomePage() {
  const { t } = useTranslation()
  const me = useCurrentUser()
  // Briefly, rather than the pitch flashing up before a returning juggler's home.
  if (me.isLoading) return <JugglingLoader message={t('common.loading')} />
  if (!me.data) {
    return (
      <LandingPage>
        {/* A screen's worth of room, so the footer isn't seen moving down. */}
        <Suspense fallback={<Box mih="100vh" />}>
          <LandingContent />
        </Suspense>
      </LandingPage>
    )
  }
  return (
    <JugglingLoaderSuspense message={t('common.loading')}>
      <SignedInHome name={me.data.isGuest ? null : me.data.username} />
    </JugglingLoaderSuspense>
  )
}
