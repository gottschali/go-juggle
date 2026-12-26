import {
  ActionIcon,
  AppShell,
  Box,
  Anchor,
  Burger,
  Group,
  NavLink,
  ScrollArea,
  Text,
  Tooltip,
} from '@mantine/core'
import { useDisclosure, useHotkeys, useLocalStorage } from '@mantine/hooks'
import { AdminIcon } from './icons'
import { lazy, Suspense, useDeferredValue, useEffect, useState } from 'react'
import { Link, Outlet, ScrollRestoration, useLocation } from 'react-router-dom'
import {
  apps,
  homeLink,
  isExternalLink,
  navGroups,
  type AppMeta,
  type NavGroup,
  type NavItem,
} from './appRegistry'
import { ActiveSessionIndicator } from './components/ActiveSessionIndicator'
import { AppBetaMark } from './components/ExperimentalRibbon'
import { HeaderBrand } from './components/HeaderBrand'
import { GuestMarker } from './components/GuestMarker'
import { SyncIndicator } from './components/SyncIndicator'
import { OwnAvatar } from './components/UserAvatar'
import { PageFooter } from './components/PageFooter'
import { ColorSchemeSync } from './components/ColorSchemeSync'
import { ActiveSessionProvider } from './context/ActiveSessionProvider'
import { JugglingLoaderSuspense } from './components/JugglingLoader'
import { useCurrentUser } from './hooks/useCurrentUser'
import { MilestoneCelebrationHost } from './pages/profile/MilestoneCelebrationHost'
import { useBadgeAnnouncements } from './hooks/useBadgeAnnouncements'
import { LoginButton } from './components/LoginButton'
import { SearchButton } from './components/SearchButton'
import { HeaderNotifications } from './components/NotificationsMenu'
import { useEdgeSwipe } from './hooks/useEdgeSwipe'
import { useIsMobile } from './hooks/useIsMobile'
import { useKeyPressed } from './hooks/useKeyPressed'
import { useAppBadge } from './hooks/useAppBadge'
import { useUpdateOnPageChange } from './hooks/useUpdateOnPageChange'
import { startBadgeSync, stopBadgeSync } from './lib/badgeSync'
import { renewSubscription } from './lib/push'
import { shellContentHeight, shellHeader, shellNavbar, shellPadding } from './shellLayout'
import { useTranslation } from 'react-i18next'
import i18next from 'i18next'

// The search palette, Ctrl+K included, is a chunk of its own, fetched as the
// shell mounts, or on a phone once search is opened or a key shows that it
// has a keyboard.
const AppSpotlight = lazy(() => import('./components/AppSpotlight'))

// Signed in only, so signed out does without its code.
const GuidedTour = lazy(() =>
  import('./components/GuidedTour').then((m) => ({ default: m.GuidedTour })),
)

// The dev account switch, in a development build only: a production build
// drops the branch, and so the chunk.
const DevAccountMenu = import.meta.env.DEV
  ? lazy(() => import('./components/DevAccountMenu'))
  : null

/** Only shown to admins. */
const adminLink: AppMeta = {
  id: 'admin',
  get label() {
    return i18next.t('common.admin')
  },
  to: '/admin',
  Icon: AdminIcon,
  get description() {
    return i18next.t('app.accountStatisticsAdministration')
  },
}

const navLabel = (item: NavItem) => ('navLabel' in item && item.navLabel) || item.label

const isActive = (item: NavItem, pathname: string) =>
  !isExternalLink(item) &&
  (pathname === item.to || (item.to !== '/' && pathname.startsWith(`${item.to}/`)))

/** A collapsible nav section, opened at first when it holds the current page. */
function NavGroupLink({ group, onNavigate }: { group: NavGroup; onNavigate: () => void }) {
  const location = useLocation()
  const [opened, setOpened] = useState(
    () => group.defaultOpened || group.items.some((item) => isActive(item, location.pathname)),
  )
  return (
    <NavLink
      // A toggle, not a link: an <a> without an href is one a crawler can't follow.
      component="button"
      label={group.label}
      leftSection={<group.Icon size={18} />}
      childrenOffset={16}
      opened={opened}
      onChange={setOpened}
    >
      {group.items.map((item) =>
        isExternalLink(item) ? (
          // NavLink names itself by its label prop, which anchor-has-content
          // can't see (the shared config leaves it out of the polymorphic
          // components for that reason; oxlint maps it to <a> anyway).
          // eslint-disable-next-line jsx-a11y/anchor-has-content
          <NavLink
            key={item.id}
            component="a"
            href={item.href}
            label={navLabel(item)}
            leftSection={<item.Icon size={18} />}
            target="_blank"
            rel="noreferrer"
            onClick={onNavigate}
          />
        ) : (
          <NavLink
            key={item.to}
            component={Link}
            to={item.to}
            label={navLabel(item)}
            leftSection={<item.Icon size={18} />}
            onClick={onNavigate}
            active={isActive(item, location.pathname)}
          />
        ),
      )}
    </NavLink>
  )
}

function App() {
  const { t } = useTranslation()
  const [opened, { toggle, open, close }] = useDisclosure()
  // Below the navbar's breakpoint (sm) it's a drawer, opened by a swipe too.
  const drawer = useIsMobile()
  // As a drawer it starts closed, so its links are rendered after the page:
  // they are half of what the first paint would otherwise wait for.
  const showNavLinks = useDeferredValue(true, !drawer)
  // Wider than the breakpoint, the navbar is closed and reopened with the
  // same burger, and the choice is kept.
  const [desktopOpened, setDesktopOpened] = useLocalStorage({
    key: 'navbar-desktop-opened',
    defaultValue: true,
  })
  useEdgeSwipe({ enabled: drawer, opened, onOpen: open, onClose: close })
  const location = useLocation()
  // On a sub-page of a mini app (a list, a trick, a session) the header names the
  // app after its own name, as the way back; the app's own page has its title.
  const path = location.pathname.replace(/\/$/, '')
  // A view of an app's page (one of its tools) is the page itself.
  const currentApp = apps.find(
    (app) =>
      path.startsWith(`${app.to}/`) &&
      !(app.viewRoutes ?? []).some((view) => path === `${app.to}/${view}`),
  )
  const meQuery = useCurrentUser()
  const [searchRequests, setSearchRequests] = useState(0)
  const requestSearch = () => setSearchRequests((n) => n + 1)
  const keyPressed = useKeyPressed()
  const withSearch = !drawer || keyPressed || searchRequests > 0
  // Until the palette is there to listen for its shortcut itself.
  useHotkeys(withSearch ? [] : [['mod+K', requestSearch]])
  // Signed in, this browser's push subscription (if any) is sent again,
  // under the account now signed in.
  const userId = meQuery.data?.id
  useBadgeAnnouncements(meQuery.data?.isGuest ? undefined : userId)
  useEffect(() => {
    if (userId) renewSubscription().catch(() => {})
  }, [userId])
  // The daily wake that keeps the app icon's badge current while the app
  // is closed (#226): on for a signed-in user, off once signed out.
  const signedOut = meQuery.isSuccess && !meQuery.data
  useEffect(() => {
    if (userId) startBadgeSync().catch(() => {})
    else if (signedOut) stopBadgeSync().catch(() => {})
  }, [userId, signedOut])
  useAppBadge()
  useUpdateOnPageChange()

  return (
    <ActiveSessionProvider>
      {/* A new page opens at its top; back and forward return to where it was left. */}
      <ScrollRestoration />
      {userId && <MilestoneCelebrationHost key={userId} />}
      <ColorSchemeSync />
      {withSearch ? (
        <Suspense fallback={null}>
          <AppSpotlight
            extraPages={meQuery.data?.isAdmin ? [adminLink] : []}
            openRequests={searchRequests}
          />
        </Suspense>
      ) : null}
      <AppShell
        header={shellHeader}
        navbar={{
          ...shellNavbar,
          collapsed: { mobile: !opened, desktop: !desktopOpened },
        }}
        padding={shellPadding}
      >
        <AppShell.Header>
          <Group h="100%" px="md" justify="space-between" wrap="nowrap">
            <Group wrap="nowrap" miw={0}>
              <Burger
                opened={drawer ? opened : desktopOpened}
                onClick={drawer ? toggle : () => setDesktopOpened((o) => !o)}
                size="sm"
                aria-label={t('app.toggleNavigation')}
              />
              <Group gap="xs" wrap="nowrap" miw={0}>
                {/* On a phone, inside an app, the logo alone leads home: the bar
                    also holds the app's name and any session or sync marker. */}
                <HeaderBrand compact={Boolean(currentApp)} />
                <AppBetaMark />
                {currentApp ? (
                  <Group gap={6} wrap="nowrap" miw={0}>
                    <Text c="dimmed" aria-hidden>
                      /
                    </Text>
                    <Anchor
                      component={Link}
                      to={currentApp.to}
                      c="inherit"
                      underline="never"
                      truncate
                    >
                      {currentApp.label}
                    </Anchor>
                  </Group>
                ) : null}
                <ActiveSessionIndicator />
                <SyncIndicator />
                {meQuery.data ? <GuestMarker user={meQuery.data} /> : null}
              </Group>
            </Group>

            <Group gap="md" wrap="nowrap">
              <Text size="sm" c="dimmed" visibleFrom="sm" style={{ whiteSpace: 'nowrap' }}>
                {t('common.tagline')}
              </Text>
              {DevAccountMenu ? (
                <Suspense fallback={null}>
                  <DevAccountMenu />
                </Suspense>
              ) : null}
              {/* Signed out too: a new version is news for everyone. */}
              <HeaderNotifications installActivity={Boolean(userId) || path.startsWith('/apps/')} />
              {meQuery.data ? (
                <Tooltip label={meQuery.data.username}>
                  <ActionIcon
                    component={Link}
                    to="/profile"
                    variant="transparent"
                    radius="xl"
                    aria-label={t('app.profileUsername', {
                      username: meQuery.data.username,
                    })}
                  >
                    <OwnAvatar username={meQuery.data.username} size={28} />
                  </ActionIcon>
                </Tooltip>
              ) : meQuery.isLoading ? null : (
                // The same corner, signed out: the way in rather than a
                // profile that is nobody's.
                <LoginButton label={t('common.logIn')} />
              )}
            </Group>
          </Group>
        </AppShell.Header>

        <AppShell.Navbar>
          <AppShell.Section mb="sm">
            <SearchButton
              onClick={() => {
                close()
                requestSearch()
              }}
            />
          </AppShell.Section>
          <AppShell.Section component={ScrollArea} grow>
            {showNavLinks ? (
              <>
                <NavLink
                  component={Link}
                  to={homeLink.to}
                  label={homeLink.label}
                  leftSection={<homeLink.Icon size={18} />}
                  onClick={close}
                  active={location.pathname === homeLink.to}
                />
                {meQuery.data?.isAdmin ? (
                  <NavLink
                    component={Link}
                    to={adminLink.to}
                    label={adminLink.label}
                    leftSection={<adminLink.Icon size={18} />}
                    onClick={close}
                    active={location.pathname === adminLink.to}
                  />
                ) : null}
                {navGroups.map((group) => (
                  <NavGroupLink key={group.id} group={group} onNavigate={close} />
                ))}
              </>
            ) : null}
          </AppShell.Section>
        </AppShell.Navbar>

        <AppShell.Main>
          {/* Pages are imported on demand (see main.tsx), so the shell is up
              while the one being opened arrives. */}
          {/* A screen tall at least, so the footer isn't seen moving down as a page fills. */}
          <Box mih={shellContentHeight}>
            <JugglingLoaderSuspense message={t('common.loading')}>
              <Outlet />
            </JugglingLoaderSuspense>
          </Box>
          <PageFooter />
          {meQuery.data ? (
            <Suspense fallback={null}>
              <GuidedTour key={meQuery.data.id} userId={meQuery.data.id} />
            </Suspense>
          ) : null}
        </AppShell.Main>
      </AppShell>
    </ActiveSessionProvider>
  )
}

export default App
