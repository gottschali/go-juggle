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
import { FlaskIcon } from "@phosphor-icons/react/dist/icons/Flask";
import { SignOutIcon } from "@phosphor-icons/react/dist/icons/SignOut";
import { UserIcon } from "@phosphor-icons/react/dist/icons/User";
import { UserCircleIcon } from "@phosphor-icons/react/dist/icons/UserCircle";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import { logout } from "./api/auth";
import { apiDocsUrl } from "./api/client";
import { apps, dashboardLink, devApps } from "./appRegistry";
import { ActiveSessionIndicator } from "./components/ActiveSessionIndicator";
import { BuildInfo } from "./components/BuildInfo";
import { ActiveSessionProvider } from "./context/ActiveSessionProvider";
import { PracticeReminder } from "./components/PracticeReminder";
import { useCurrentUser } from "./hooks/useCurrentUser";
import { useDetectedSiteswap } from "./hooks/useDetectedSiteswap";

const navItems = [dashboardLink, ...apps];

const siteswapInfoApp = apps.find((app) => app.to === "/apps/info")!;
const siteswapInfoHref = (pattern: string) =>
  `${siteswapInfoApp.to}?pattern=${encodeURIComponent(pattern)}`;

const faviconUrl = `${import.meta.env.BASE_URL}favicon.svg`;

const externalLinks = [{ label: "API Docs", href: apiDocsUrl }];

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
  const filteredNavItems = useMemo(
    () =>
      navItems.filter((item) =>
        item.label.toLowerCase().includes(normalizedSearch),
      ),
    [normalizedSearch],
  );
  const filteredDevItems = useMemo(
    () =>
      devApps.filter((item) =>
        item.label.toLowerCase().includes(normalizedSearch),
      ),
    [normalizedSearch],
  );

  const leaveSearch = () => {
    setSearchTerm("");
    close();
  };
  // Enter opens the first match: the siteswap, else the first page.
  const openFirstMatch = () => {
    const first = searchedSiteswap
      ? siteswapInfoHref(searchTerm.trim())
      : (filteredNavItems[0] ?? filteredDevItems[0])?.to;
    if (!first) return;
    navigate(first);
    leaveSearch();
  };

  return (
    <ActiveSessionProvider>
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
                    <ActionIcon variant="subtle" aria-label={`Account: ${meQuery.data.email}`}>
                      <UserCircleIcon size={22} />
                    </ActionIcon>
                  </Menu.Target>
                  <Menu.Dropdown>
                    <Menu.Label>{meQuery.data.email}</Menu.Label>
                    <Menu.Item
                      component={Link}
                      to="/profile"
                      leftSection={<UserIcon size={14} />}
                    >
                      Profile
                    </Menu.Item>
                    <Menu.Item
                      leftSection={<SignOutIcon size={14} />}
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
            {filteredNavItems.map((item) => (
              <NavLink
                key={item.to}
                component={Link}
                to={item.to}
                label={item.label}
                leftSection={<item.Icon size={18} />}
                onClick={close}
                active={
                  location.pathname === item.to ||
                  (item.to !== "/" && location.pathname.startsWith(item.to))
                }
              />
            ))}
            {filteredDevItems.length > 0 ? (
              <NavLink
                label="Dev"
                leftSection={<FlaskIcon size={18} />}
                childrenOffset={16}
                defaultOpened={devApps.some((item) =>
                  location.pathname.startsWith(item.to),
                )}
              >
                {filteredDevItems.map((item) => (
                  <NavLink
                    key={item.to}
                    component={Link}
                    to={item.to}
                    label={item.label}
                    leftSection={<item.Icon size={18} />}
                    onClick={close}
                    active={location.pathname.startsWith(item.to)}
                  />
                ))}
              </NavLink>
            ) : null}
            {externalLinks.map((item) => (
              <NavLink
                key={item.href}
                component="a"
                href={item.href}
                label={item.label}
                target="_blank"
                rel="noreferrer"
                onClick={close}
              />
            ))}
          </AppShell.Section>
          <AppShell.Section pt="xs">
            <BuildInfo />
          </AppShell.Section>
        </AppShell.Navbar>

        <AppShell.Main>
          <PracticeReminder />
          <Outlet />
        </AppShell.Main>
      </AppShell>
    </ActiveSessionProvider>
  );
}

export default App;
