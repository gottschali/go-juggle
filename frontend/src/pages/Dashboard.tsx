import {
  ActionIcon,
  Container,
  Group,
  Stack,
  Text,
  Title,
  VisuallyHidden,
} from "@mantine/core";
import { useMemo, useState } from "react";
import { MiniAppCard } from "../components/MiniAppCard";
import { PlaceholderPanel } from "../components/PlaceholderPanel";
import { SiteswapDiagramPanel } from "../components/SiteswapDiagramPanel";
import { SiteswapGeneratorPanel } from "../components/SiteswapGeneratorPanel";
import { SiteswapGraphPanel } from "../components/SiteswapGraphPanel";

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
    id: "generator",
    title: "Siteswap Generator",
    description: "Generate siteswap patterns from constraints.",
    status: "Migration",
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

// TODO: ideally is in sync with the Navigation in the main app
//  so could be driven by config data
// TODO: ideally the user can arrange the order (not a priority)
export function Dashboard() {
  const [cardOrder, setCardOrder] = useState(
    dashboardCards.map((card) => card.id),
  );
  const cardsById = useMemo(
    () => new Map(dashboardCards.map((card) => [card.id, card])),
    [],
  );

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
            This is a collection of Juggling mini apps I have been building,
            mostly exploring{" "}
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
