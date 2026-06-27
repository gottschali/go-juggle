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
import { SiteswapMatrixPanel } from "../components/SiteswapMatrixPanel";
import { ArrowUpIcon } from "@phosphor-icons/react/dist/icons/ArrowUp";
import { ArrowDownIcon } from "@phosphor-icons/react/dist/icons/ArrowDown";
import { SiteswapLadderPanel } from "../components/SiteswapLadderPanel";
import { SiteswapTrainerPanel } from "../components/SiteswapTrainerPanel";
import { appsById } from "../appRegistry";

interface DashboardCard {
  id: string;
  description: string;
  status?: string;
  panel: React.ReactNode;
  // Fallback title for cards without a registry entry (e.g. the "more" placeholder).
  title?: string;
}

const dashboardCards: DashboardCard[] = [
  {
    id: "info",
    description: "Inspect siteswap properties and validation details.",
    panel: <SiteswapInfoPanel compact />,
  },
  {
    id: "graph",
    description: "Render a state graph for a props/height configuration.",
    panel: <SiteswapGraphPanel />,
  },
  {
    id: "diagram",
    description: "Generate transition tables.",
    panel: <SiteswapDiagramPanel />,
  },
  {
    id: "generator",
    description: "Generate siteswap patterns from constraints.",
    panel: <SiteswapGeneratorPanel />,
  },
  {
    id: "matrix",
    description: "Pick a pattern from a matrix.",
    panel: <SiteswapMatrixPanel />,
  },
  {
    id: "ladder",
    description: "Ladder diagram visualizing the orbits.",
    status: "Migration",
    panel: <SiteswapLadderPanel />,
  },
  {
    id: "trainer",
    description: "Practise a pattern as a sliding reel of throws.",
    panel: <SiteswapTrainerPanel />,
  },
  {
    id: "audio",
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
    description: "Create juggling patterns using cards.",
    status: "Migration",
    panel: <PlaceholderPanel status="Demo placeholder for juggling cards." />,
  },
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

          const meta = appsById[card.id];
          const title = meta?.label ?? card.title ?? card.id;
          const Icon = meta?.Icon;

          return (
            <MiniAppCard
              key={card.id}
              title={title}
              description={card.description}
              actionTo={meta?.to}
              status={card.status}
              icon={Icon ? <Icon size={20} /> : undefined}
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
