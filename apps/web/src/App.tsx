import {
  ActionIcon,
  AppShell,
  Anchor,
  Burger,
  Group,
  NavLink,
  ScrollArea,
  Text,
  TextInput,
  Title,
  Tooltip,
} from '@mantine/core'
import { useDisclosure } from '@mantine/hooks'
import { AccountIcon, AdminIcon, LexiconIcon } from './icons'
import { useMemo, useState } from 'react'
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom'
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
import { BuildInfo } from './components/BuildInfo'
import { SidebarFooter } from './components/SidebarFooter'
import { ColorSchemeSync } from './components/ColorSchemeSync'
import { ActiveSessionProvider } from './context/ActiveSessionProvider'
import { GuidedTour } from './components/GuidedTour'
import { JugglingLoaderSuspense } from './components/JugglingLoader'
import { useCurrentUser } from './hooks/useCurrentUser'
import { LoginButton } from './components/LoginButton'
import { HeaderNotifications } from './components/NotificationsMenu'
import { useDetectedSiteswap } from './hooks/useDetectedSiteswap'
import { useEdgeSwipe } from './hooks/useEdgeSwipe'
import { useIsMobile } from './hooks/useIsMobile'
import { searchGlossary } from './lib/glossary'
import { glossaryHref, siteswapInfoHref } from './lib/routes'

const siteswapInfoApp = apps.find((app) => app.to === '/apps/info')!

const faviconUrl = `${import.meta.env.BASE_URL}favicon.svg`

/** Only shown to admins. */
const adminLink: AppMeta = {
  id: 'admin',
  label: 'Admin',
  to: '/admin',
  Icon: AdminIcon,
  description: 'Account statistics and administration.',
}

const navLabel = (item: NavItem) => ('navLabel' in item && item.navLabel) || item.label

const isActive = (item: NavItem, pathname: string) =>
  !isExternalLink(item) &&
  (pathname === item.to || (item.to !== '/' && pathname.startsWith(`${item.to}/`)))

/** A collapsible nav section; searching opens every group with a match. */
function NavGroupLink({
  group,
  items,
  searching,
  onNavigate,
}: {
  group: NavGroup
  items: NavItem[]
  searching: boolean
  onNavigate: () => void
}) {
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
      opened={searching || opened}
      onChange={setOpened}
    >
      {items.map((item) =>
        isExternalLink(item) ? (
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
  const [opened, { toggle, open, close }] = useDisclosure()
  // Below the navbar's breakpoint (sm) it's a drawer, opened by a swipe too.
  const drawer = useIsMobile()
  useEdgeSwipe({ enabled: drawer, opened, onOpen: open, onClose: close })
  const [searchTerm, setSearchTerm] = useState('')
  const location = useLocation()
  const meQuery = useCurrentUser()
  const navigate = useNavigate()
  // A siteswap typed into the search offers its Siteswap Info page.
  const searchedSiteswap = useDetectedSiteswap(searchTerm, 150).info
  const normalizedSearch = searchTerm.trim().toLowerCase()
  const searching = normalizedSearch !== ''
  const matches = (item: NavItem) =>
    navLabel(item).toLowerCase().includes(normalizedSearch) ||
    item.label.toLowerCase().includes(normalizedSearch)
  const filteredGroups = useMemo(
    () =>
      navGroups
        .map((group) => ({ group, items: group.items.filter(matches) }))
        .filter(({ items }) => items.length > 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [normalizedSearch],
  )
  const showHome = matches(homeLink)
  // The glossary's terms too, after the pages: a few, enough to find one.
  const glossaryMatches = searchGlossary(normalizedSearch).slice(0, 5)

  const leaveSearch = () => {
    setSearchTerm('')
    close()
  }
  // Enter opens the first match: the siteswap, else the first page.
  const openFirstMatch = () => {
    const first = searchedSiteswap
      ? siteswapInfoHref(searchTerm.trim())
      : [...(showHome ? [homeLink] : []), ...filteredGroups.flatMap(({ items }) => items)]
          .filter((item) => !isExternalLink(item))
          .map((item) => (item as AppMeta).to)
          .concat(glossaryMatches.map((term) => glossaryHref(term.id)))[0]
    if (!first) return
    navigate(first)
    leaveSearch()
  }

  return (
    <ActiveSessionProvider>
      <ColorSchemeSync />
      <AppShell
        // 64px of bar below whatever the notch takes (theme.module.css).
        header={{ height: 'calc(4rem + env(safe-area-inset-top))' }}
        navbar={{ width: 260, breakpoint: 'sm', collapsed: { mobile: !opened } }}
        padding="md"
      >
        <AppShell.Header>
          <Group h="100%" px="md" justify="space-between">
            <Group>
              <Burger
                opened={opened}
                onClick={toggle}
                hiddenFrom="sm"
                size="sm"
                aria-label="Toggle navigation"
              />
              <Group gap="xs">
                <Anchor component={Link} to="/" c="inherit" underline="never">
                  <Group gap="xs">
                    {/* The title beside it names the app already. */}
                    <img src={faviconUrl} alt="" width={24} height={24} />
                    <Title order={3}>Go Juggle</Title>
                  </Group>
                </Anchor>
                <ActiveSessionIndicator />
              </Group>
            </Group>

            <Group gap="md">
              <Text size="sm" c="dimmed" visibleFrom="sm" style={{ whiteSpace: 'nowrap' }}>
                Juggling, Algorithms, and Math.
              </Text>
              {/* Signed out too: a new version is news for everyone. */}
              <HeaderNotifications />
              {meQuery.data ? (
                <Tooltip label={meQuery.data.username}>
                  <ActionIcon
                    component={Link}
                    to="/profile"
                    aria-label={`Profile: ${meQuery.data.username}`}
                  >
                    <AccountIcon size={22} />
                  </ActionIcon>
                </Tooltip>
              ) : meQuery.isLoading ? null : (
                // The same corner, signed out: the way in rather than a
                // profile that is nobody's.
                <LoginButton label="Log in" />
              )}
            </Group>
          </Group>
        </AppShell.Header>

        <AppShell.Navbar>
          <AppShell.Section mb="sm">
            <TextInput
              aria-label="Search navigation"
              size="sm"
              placeholder="Search navigation"
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.currentTarget.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') openFirstMatch()
              }}
            />
          </AppShell.Section>
          <AppShell.Section component={ScrollArea} grow>
            {searchedSiteswap ? (
              <NavLink
                component={Link}
                to={siteswapInfoHref(searchTerm.trim())}
                label={`Siteswap Info: ${searchTerm.trim()}`}
                description={
                  searchedSiteswap.name ||
                  `${searchedSiteswap.props} ${searchedSiteswap.props === 1 ? 'prop' : 'props'}`
                }
                leftSection={<siteswapInfoApp.Icon size={18} />}
                onClick={leaveSearch}
                variant="light"
                active
              />
            ) : null}
            {showHome ? (
              <NavLink
                component={Link}
                to={homeLink.to}
                label={homeLink.label}
                leftSection={<homeLink.Icon size={18} />}
                onClick={close}
                active={location.pathname === homeLink.to}
              />
            ) : null}
            {meQuery.data?.isAdmin && matches(adminLink) ? (
              <NavLink
                component={Link}
                to={adminLink.to}
                label={adminLink.label}
                leftSection={<adminLink.Icon size={18} />}
                onClick={close}
                active={location.pathname === adminLink.to}
              />
            ) : null}
            {filteredGroups.map(({ group, items }) => (
              <NavGroupLink
                key={group.id}
                group={group}
                items={items}
                searching={searching}
                onNavigate={close}
              />
            ))}
            {glossaryMatches.map((term) => (
              <NavLink
                key={term.id}
                component={Link}
                to={glossaryHref(term.id)}
                label={term.title}
                description={term.short}
                leftSection={<LexiconIcon size={18} />}
                onClick={leaveSearch}
                active={location.pathname === glossaryHref(term.id)}
              />
            ))}
          </AppShell.Section>
          {/* Small print, left out of the phone's drawer: Settings links the pages too. */}
          <AppShell.Section pt="xs" visibleFrom="sm">
            <SidebarFooter onNavigate={close} />
            <BuildInfo />
          </AppShell.Section>
        </AppShell.Navbar>

        <AppShell.Main>
          {/* Pages are imported on demand (see main.tsx), so the shell is up
              while the one being opened arrives. */}
          <JugglingLoaderSuspense message="Loading...">
            <Outlet />
          </JugglingLoaderSuspense>
          {meQuery.data ? <GuidedTour key={meQuery.data.id} userId={meQuery.data.id} /> : null}
        </AppShell.Main>
      </AppShell>
    </ActiveSessionProvider>
  )
}

export default App
