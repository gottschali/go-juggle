import {
  ActionIcon,
  AppShell,
  Anchor,
  Burger,
  Group,
  Menu,
  NavLink,
  ScrollArea,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { AccountIcon, AdminIcon, LogOutIcon, ProfileIcon } from "./icons";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import { logout } from "./api/auth";
import { apps, dashboardLink, isExternalLink, navGroups, type AppMeta, type NavGroup, type NavItem } from "./appRegistry";
import { ActiveSessionIndicator } from "./components/ActiveSessionIndicator";
import { BuildInfo } from "./components/BuildInfo";
import { SidebarFooter } from "./components/SidebarFooter";
import { ColorSchemeSync } from "./components/ColorSchemeSync";
import { ActiveSessionProvider } from "./context/ActiveSessionProvider";
import { PracticeReminder } from "./components/PracticeReminder";
import { UpdateBanner } from "./components/UpdateBanner";
import { useCurrentUser } from "./hooks/useCurrentUser";
import { useDetectedSiteswap } from "./hooks/useDetectedSiteswap";

const siteswapInfoApp = apps.find((app) => app.to === "/apps/info")!;
const siteswapInfoHref = (pattern: string) =>
  `${siteswapInfoApp.to}?pattern=${encodeURIComponent(pattern)}`;

const faviconUrl = `${import.meta.env.BASE_URL}favicon.svg`;

/** Only shown to admins. */
const adminLink: AppMeta = {
  id: "admin",
  label: "Admin",
  to: "/admin",
  Icon: AdminIcon,
  description: "Account statistics and administration.",
};

const navLabel = (item: NavItem) => ("navLabel" in item && item.navLabel) || item.label;

const isActive = (item: NavItem, pathname: string) =>
  !isExternalLink(item) &&
  (pathname === item.to || (item.to !== "/" && pathname.startsWith(`${item.to}/`)));

/** A collapsible nav section; searching opens every group with a match. */
function NavGroupLink({
  group,
  items,
  searching,
  onNavigate,
}: {
  group: NavGroup;
  items: NavItem[];
  searching: boolean;
  onNavigate: () => void;
}) {
  const location = useLocation();
  const [opened, setOpened] = useState(
    () => group.defaultOpened || group.items.some((item) => isActive(item, location.pathname)),
  );
  return (
    <NavLink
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
  );
}

function App() {
  const [opened, { toggle, close }] = useDisclosure();
  const [searchTerm, setSearchTerm] = useState("");
  const location = useLocation();
  const queryClient = useQueryClient();
  const meQuery = useCurrentUser();
  const logoutMutation = useMutation({
    mutationFn: logout,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["me"] }),
  });
  const navigate = useNavigate();
  // A siteswap typed into the search offers its Siteswap Info page.
  const searchedSiteswap = useDetectedSiteswap(searchTerm, 150).info;
  const normalizedSearch = searchTerm.trim().toLowerCase();
  const searching = normalizedSearch !== "";
  const matches = (item: NavItem) =>
    navLabel(item).toLowerCase().includes(normalizedSearch) ||
    item.label.toLowerCase().includes(normalizedSearch);
  const filteredGroups = useMemo(
    () =>
      navGroups
        .map((group) => ({ group, items: group.items.filter(matches) }))
        .filter(({ items }) => items.length > 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [normalizedSearch],
  );
  const showDashboard = matches(dashboardLink);

  const leaveSearch = () => {
    setSearchTerm("");
    close();
  };
  // Enter opens the first match: the siteswap, else the first page.
  const openFirstMatch = () => {
    const first = searchedSiteswap
      ? siteswapInfoHref(searchTerm.trim())
      : [...(showDashboard ? [dashboardLink] : []), ...filteredGroups.flatMap(({ items }) => items)]
          .filter((item) => !isExternalLink(item))
          .map((item) => (item as AppMeta).to)[0];
    if (!first) return;
    navigate(first);
    leaveSearch();
  };

  return (
    <ActiveSessionProvider>
      <ColorSchemeSync />
      <AppShell
        header={{ height: 64 }}
        navbar={{ width: 260, breakpoint: "sm", collapsed: { mobile: !opened } }}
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
              />
              <Group gap="xs">
                <Anchor component={Link} to="/" c="inherit" underline="never">
                  <Group gap="xs">
                    <img
                      src={faviconUrl}
                      alt="Go Juggle"
                      width={24}
                      height={24}
                    />
                    <Title order={3}>Go Juggle</Title>
                  </Group>
                </Anchor>
                <ActiveSessionIndicator />
              </Group>
            </Group>

            <Group gap="md">
              <Text size="sm" c="dimmed" visibleFrom="sm" style={{ whiteSpace: "nowrap" }}>
                Juggling, Algorithms, and Math.
              </Text>
              {meQuery.data ? (
                <Menu shadow="md" position="bottom-end">
                  <Menu.Target>
                    <ActionIcon variant="subtle" aria-label={`Account: ${meQuery.data.username}`}>
                      <AccountIcon size={22} />
                    </ActionIcon>
                  </Menu.Target>
                  <Menu.Dropdown>
                    <Menu.Label>{meQuery.data.username}</Menu.Label>
                    <Menu.Item
                      component={Link}
                      to="/profile"
                      leftSection={<ProfileIcon size={14} />}
                    >
                      Profile
                    </Menu.Item>
                    <Menu.Item
                      leftSection={<LogOutIcon size={14} />}
                      onClick={() => logoutMutation.mutate()}
                    >
                      Log out
                    </Menu.Item>
                  </Menu.Dropdown>
                </Menu>
              ) : null}
            </Group>
          </Group>
        </AppShell.Header>

        <AppShell.Navbar p="md">
          <AppShell.Section mb="sm">
            <TextInput
              size="sm"
              placeholder="Search navigation"
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.currentTarget.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") openFirstMatch();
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
                  `${searchedSiteswap.props} ${searchedSiteswap.props === 1 ? "prop" : "props"}`
                }
                leftSection={<siteswapInfoApp.Icon size={18} />}
                onClick={leaveSearch}
                variant="light"
                active
              />
            ) : null}
            {showDashboard ? (
              <NavLink
                component={Link}
                to={dashboardLink.to}
                label={dashboardLink.label}
                leftSection={<dashboardLink.Icon size={18} />}
                onClick={close}
                active={location.pathname === dashboardLink.to}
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
          </AppShell.Section>
          <AppShell.Section pt="xs">
            <SidebarFooter onNavigate={close} />
            <BuildInfo />
          </AppShell.Section>
        </AppShell.Navbar>

        <AppShell.Main>
          <UpdateBanner />
          <PracticeReminder />
          <Outlet />
        </AppShell.Main>
      </AppShell>
    </ActiveSessionProvider>
  );
}

export default App;
