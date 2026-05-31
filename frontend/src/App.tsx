import {
  AppShell,
  Anchor,
  Burger,
  Group,
  NavLink,
  ScrollArea,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { useMemo, useState } from "react";
import { Link, Outlet, useLocation } from "react-router-dom";
import { apiDocsUrl, legacyGeneratorUrl } from "./api/client";

const navItems = [
  { label: "Dashboard", to: "/" },
  { label: "Siteswap Graph", to: "/apps/graph" },
  { label: "Siteswap Diagram", to: "/apps/diagram" },
  { label: "Siteswap Info", to: "/apps/info" },
  { label: "Siteswap Generator", to: "/apps/generator" },
  { label: "Siteswap Matrix", to: "/apps/matrix" },
  { label: "Ladder Diagram", to: "/apps/ladder" },
  { label: "Audio Counter", to: "/apps/audio" },
  { label: "Juggling Cards", to: "/apps/cards" },
];

const faviconUrl = `${import.meta.env.BASE_URL}favicon.svg`;

const externalLinks = [
  { label: "API Docs", href: apiDocsUrl },
  { label: "Legacy Generator", href: legacyGeneratorUrl },
];

function App() {
  const [opened, { toggle, close }] = useDisclosure();
  const [searchTerm, setSearchTerm] = useState("");
  const location = useLocation();
  const normalizedSearch = searchTerm.trim().toLowerCase();
  const filteredNavItems = useMemo(
    () =>
      navItems.filter((item) =>
        item.label.toLowerCase().includes(normalizedSearch),
      ),
    [normalizedSearch],
  );

  return (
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
            </Group>
          </Group>

          <Text size="sm" c="dimmed">
            React + Vite + Mantine
          </Text>
        </Group>
      </AppShell.Header>

      <AppShell.Navbar p="md">
        <AppShell.Section mb="sm">
          <TextInput
            size="sm"
            placeholder="Search navigation"
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.currentTarget.value)}
          />
        </AppShell.Section>
        <AppShell.Section component={ScrollArea} grow>
          {filteredNavItems.map((item) => (
            <NavLink
              key={item.to}
              component={Link}
              to={item.to}
              label={item.label}
              onClick={close}
              active={
                location.pathname === item.to ||
                (item.to !== "/" && location.pathname.startsWith(item.to))
              }
            />
          ))}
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
      </AppShell.Navbar>

      <AppShell.Main>
        <Outlet />
      </AppShell.Main>
    </AppShell>
  );
}

export default App;
