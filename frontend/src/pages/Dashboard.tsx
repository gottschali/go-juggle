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

interface DashboardCard {
  id: string;
  title: string;
  description: string;
  status?: string;
  actionTo?: string;
  panel: React.ReactNode;
}

const dashboardCards: DashboardCard[] = [
  {
    id: "graph",
    title: "Siteswap Graph",
    description: "Render a state graph for a props/height configuration.",
    actionTo: "/apps/graph",
    panel: <SiteswapGraphPanel />,
  },
  {
    id: "diagram",
    title: "Siteswap Diagram",
    description: "Generate the ASCII transition diagram from the API.",
    actionTo: "/apps/diagram",
    panel: <SiteswapDiagramPanel />,
  },
  {
    id: "info",
    title: "Siteswap Info",
    description: "Inspect siteswap properties and validation details.",
    status: "Alpha",
    actionTo: "/apps/info",
    panel: <SiteswapInfoPanel />,
  },
  {
    id: "generator",
    title: "Siteswap Generator",
    description: "Generate siteswap patterns from constraints.",
    actionTo: "/apps/generator",
    panel: <SiteswapGeneratorPanel />,
  },
  {
    id: "matrix",
    title: "Siteswap Matrix",
    description: "Migrate the current matrix tooling into React.",
    status: "Migration",
    panel: (
      <PlaceholderPanel
        status="Placeholder for the matrix renderer."
        details="Will consume /api/v1 endpoints once migrated."
      />
    ),
  },
  {
    id: "ladder",
    title: "Siteswap Ladder Diagram",
    description: "Bring the ladder diagram component into the new UI.",
    status: "Migration",
    panel: (
      <PlaceholderPanel
        status="Placeholder for ladder diagram work."
        details="Plan to reuse the existing Go graph data."
      />
    ),
  },
  {
    id: "audio",
    title: "Audio Counter",
    description: "Integrate the separate audio counter project.",
    status: "Migration",
    panel: (
      <PlaceholderPanel
        status="Audio counter integration pending."
        details="Will link to the legacy project in the interim."
      />
    ),
  },
  {
    id: "cards",
    title: "Juggling Cards",
    description: "Demo-style cards for showcasing sequences.",
    status: "Demo",
    panel: <PlaceholderPanel status="Demo placeholder for juggling cards." />,
  },
  {
    id: "more",
    title: "More coming",
    description: "Drop new mini apps here as they land.",
    panel: <PlaceholderPanel status="Space reserved for future modules." />,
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
    const missing = defaultDashboardOrder.filter((id) => !filtered.includes(id));
    return [...filtered, ...missing];
  } catch {
    return defaultDashboardOrder;
  }
};

// TODO: ideally is in sync with the Navigation in the main app
//  so could be driven by config data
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
            A React-powered dashboard of mini apps, mostly exploring{" "}
            <a href="https://en.wikipedia.org/wiki/Siteswap">Siteswaps</a> and
            the mathematics of juggling. 🚧 Work In Progress 🚧
          </Text>
        </div>

        {cardOrder.map((cardId, index) => {
          const card = cardsById.get(cardId);
          if (!card) {
            return null;
          }

          return (
            <MiniAppCard
              key={card.id}
              title={card.title}
              description={card.description}
              actionTo={card.actionTo}
              status={card.status}
              headerActions={
                <Group gap={4}>
                  <ActionIcon
                    size="sm"
                    variant="light"
                    aria-label={`Move ${card.title} up`}
                    disabled={index === 0}
                    onClick={() => moveCard(index, -1)}
                  >
                    <span aria-hidden="true">↑</span>
                    <VisuallyHidden>Move up</VisuallyHidden>
                  </ActionIcon>
                  <ActionIcon
                    size="sm"
                    variant="light"
                    aria-label={`Move ${card.title} down`}
                    disabled={index === cardOrder.length - 1}
                    onClick={() => moveCard(index, 1)}
                  >
                    <span aria-hidden="true">↓</span>
                    <VisuallyHidden>Move down</VisuallyHidden>
                  </ActionIcon>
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
