import {
  ActionIcon,
  Container,
  Group,
  Stack,
  Text,
  Title,
  VisuallyHidden,
} from "@mantine/core";
import { useEffect, useMemo, useState } from "react";
import { MiniAppCard } from "../components/MiniAppCard";
import { PlaceholderPanel } from "../components/PlaceholderPanel";
import { SiteswapDiagramPanel } from "../components/SiteswapDiagramPanel";
import { SiteswapGeneratorPanel } from "../components/SiteswapGeneratorPanel";
import { SiteswapGraphPanel } from "../components/SiteswapGraphPanel";
import { SiteswapInfoPanel } from "../components/SiteswapInfoPanel";
import { SiteswapExplorerPanel } from "../components/SiteswapExplorerPanel";
import { SiteswapMatrixPanel } from "../components/SiteswapMatrixPanel";
import { ArrowUpIcon } from "@phosphor-icons/react/dist/icons/ArrowUp";
import { ArrowDownIcon } from "@phosphor-icons/react/dist/icons/ArrowDown";
import { SiteswapTrainerPanel } from "../components/SiteswapTrainerPanel";
import { apps } from "../appRegistry";

interface DashboardCard {
  id: string;
  title: string;
  description: string;
  status?: string;
  // Route to the standalone mini app, if any (the "more" placeholder has none).
  to?: string;
  panel: React.ReactNode;
}

// The rendered panel for each mini app, keyed by registry id.
const panelsById: Record<string, React.ReactNode> = {
  graph: <SiteswapGraphPanel />,
  diagram: <SiteswapDiagramPanel />,
  info: <SiteswapInfoPanel compact />,
  generator: <SiteswapGeneratorPanel />,
  matrix: <SiteswapMatrixPanel />,
  explorer: <SiteswapExplorerPanel />,
  trainer: <SiteswapTrainerPanel />,
  audio: (
    <PlaceholderPanel
      status="Audio counter integration pending."
      details="Will link to the legacy project in the interim."
    />
  ),
  cards: <PlaceholderPanel status="Demo placeholder for juggling cards." />,
};

// Cards are driven by the shared app registry, plus a dashboard-only placeholder.
const dashboardCards: DashboardCard[] = [
  ...apps.map((app) => ({
    id: app.id,
    title: app.label,
    description: app.description,
    status: app.status,
    to: app.to,
    panel: panelsById[app.id],
  })),
  {
    id: "more",
    title: "More coming",
    description: "More mini apps are in the works...",
    panel: <PlaceholderPanel status="Stay tuned." />,
  },
];

const dashboardOrderStorageKey = "go-juggle-dashboard-order";
const defaultDashboardOrder = dashboardCards.map((card) => card.id);

const loadDashboardOrder = () => {
  if (typeof window === "undefined") {
    return defaultDashboardOrder;
  }

  const stored = window.localStorage.getItem(dashboardOrderStorageKey);
  if (!stored) {
    return defaultDashboardOrder;
  }

  try {
    const parsed = JSON.parse(stored);
    if (!Array.isArray(parsed)) {
      return defaultDashboardOrder;
    }
    const filtered = parsed.filter((id) => defaultDashboardOrder.includes(id));
    const missing = defaultDashboardOrder.filter(
      (id) => !filtered.includes(id),
    );
    return [...filtered, ...missing];
  } catch {
    return defaultDashboardOrder;
  }
};

export function Dashboard() {
  const [cardOrder, setCardOrder] = useState(loadDashboardOrder);
  const cardsById = useMemo(
    () => new Map(dashboardCards.map((card) => [card.id, card])),
    [],
  );

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    window.localStorage.setItem(
      dashboardOrderStorageKey,
      JSON.stringify(cardOrder),
    );
  }, [cardOrder]);

  const moveCard = (index: number, direction: -1 | 1) => {
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= cardOrder.length) {
      return;
    }

    setCardOrder((current) => {
      const next = [...current];
      const [moved] = next.splice(index, 1);
      next.splice(nextIndex, 0, moved);
      return next;
    });
  };

  return (
    <Container size="lg">
      <Stack gap="lg">
        <div>
          <Title order={2}>Go Juggle Playground</Title>
          <Text c="dimmed" size="sm">
            A collection of mini apps for exploring{" "}
            <a href="https://en.wikipedia.org/wiki/Siteswap">Siteswaps</a> and
            the mathematics of juggling. Work In Progress.
          </Text>
        </div>

        {cardOrder.map((cardId, index) => {
          const card = cardsById.get(cardId);
          if (!card) {
            return null;
          }

          const title = card.title;

          return (
            <MiniAppCard
              key={card.id}
              title={title}
              description={card.description}
              actionTo={card.to}
              status={card.status}
              headerActions={
                <Group gap={4}>
                  {index > 0 && (
                    <ActionIcon
                      size="sm"
                      variant="subtle"
                      aria-label={`Move ${title} up`}
                      onClick={() => moveCard(index, -1)}
                    >
                      <ArrowUpIcon size={8} />
                      <VisuallyHidden>Move up</VisuallyHidden>
                    </ActionIcon>
                  )}
                  {index < cardOrder.length - 1 && (
                    <ActionIcon
                      size="sm"
                      variant="subtle"
                      aria-label={`Move ${title} down`}
                      onClick={() => moveCard(index, 1)}
                    >
                      <ArrowDownIcon size={8} />
                      <VisuallyHidden>Move down</VisuallyHidden>
                    </ActionIcon>
                  )}
                </Group>
              }
            >
              {card.panel}
            </MiniAppCard>
          );
        })}
      </Stack>
    </Container>
  );
}
