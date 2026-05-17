import { Container, Stack, Text, Title } from '@mantine/core'
import { MiniAppCard } from '../components/MiniAppCard'
import { PlaceholderPanel } from '../components/PlaceholderPanel'
import { SiteswapDiagramPanel } from '../components/SiteswapDiagramPanel'
import { SiteswapGraphPanel } from '../components/SiteswapGraphPanel'
import { SiteswapInfoPanel } from '../components/SiteswapInfoPanel'

export function Dashboard() {
  return (
    <Container size="lg">
      <Stack gap="lg">
        <div>
          <Title order={2}>Go Juggle Playground</Title>
          <Text c="dimmed" size="sm">
            A React-powered dashboard of mini apps, connected to the existing Go API.
          </Text>
        </div>

        <MiniAppCard
          title="Siteswap Info"
          description="Analyze a pattern and inspect its core properties."
          actionTo="/apps/info"
        >
          <SiteswapInfoPanel />
        </MiniAppCard>

        <MiniAppCard
          title="Siteswap Graph"
          description="Render a state graph for a props/height configuration."
          actionTo="/apps/graph"
        >
          <SiteswapGraphPanel />
        </MiniAppCard>

        <MiniAppCard
          title="Siteswap Diagram"
          description="Generate the ASCII transition diagram from the API."
          actionTo="/apps/diagram"
        >
          <SiteswapDiagramPanel />
        </MiniAppCard>

        <MiniAppCard
          title="Siteswap Matrix"
          description="Migrate the current matrix tooling into React."
          status="Migration"
        >
          <PlaceholderPanel status="Placeholder for the matrix renderer." details="Will consume /api/v1 endpoints once migrated." />
        </MiniAppCard>

        <MiniAppCard
          title="Siteswap Ladder Diagram"
          description="Bring the ladder diagram component into the new UI."
          status="Migration"
        >
          <PlaceholderPanel status="Placeholder for ladder diagram work." details="Plan to reuse the existing Go graph data." />
        </MiniAppCard>

        <MiniAppCard
          title="Audio Counter"
          description="Integrate the separate audio counter project." 
          status="Migration"
        >
          <PlaceholderPanel status="Audio counter integration pending." details="Will link to the legacy project in the interim." />
        </MiniAppCard>

        <MiniAppCard
          title="Juggling Cards"
          description="Demo-style cards for showcasing sequences."
          status="Demo"
        >
          <PlaceholderPanel status="Demo placeholder for juggling cards." />
        </MiniAppCard>

        <MiniAppCard
          title="More coming"
          description="Drop new mini apps here as they land."
        >
          <PlaceholderPanel status="Space reserved for future modules." />
        </MiniAppCard>
      </Stack>
    </Container>
  )
}
