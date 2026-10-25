import { Anchor, Card, Group, SimpleGrid, Stack, Text, ThemeIcon, Title } from '@mantine/core'
import { Link } from 'react-router-dom'
import { siteswapTools } from '../appRegistry'
import { siteswapInfoHref } from '../lib/routes'
import { Term } from '../components/Term'

/**
 * The siteswap tools' front door: what a siteswap is in a few lines, then
 * a card per tool saying what it is for. Only links: each tool loads when
 * it is opened.
 */
export default function SiteswapToolsPage() {
  return (
    <Stack gap="lg">
      <Stack gap="xs" maw={720}>
        <Text>
          A siteswap writes a juggling pattern as numbers: how many beats each throw stays in the
          air.{' '}
          <Anchor component={Link} to={siteswapInfoHref('3')}>
            3
          </Anchor>{' '}
          is the three-ball cascade, and{' '}
          <Anchor component={Link} to={siteswapInfoHref('531')}>
            531
          </Anchor>{' '}
          throws a high one, a cascade throw and a quick pass across. These tools analyse, find and
          draw such patterns, all computed in your browser.
        </Text>
        <Text size="sm" c="dimmed">
          New to <Term id="siteswap">siteswaps</Term>? Start with Siteswap Info and type in a
          pattern.
        </Text>
      </Stack>
      <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="md">
        {siteswapTools.map((tool) => (
          <Card key={tool.id} component={Link} to={tool.to} radius="lg" padding="lg">
            <Stack gap="xs">
              <Group gap="sm" wrap="nowrap">
                <ThemeIcon size={40} radius="xl" variant="light">
                  <tool.Icon size={22} />
                </ThemeIcon>
                <Title order={4}>{tool.label}</Title>
              </Group>
              <Text size="sm" c="dimmed">
                {tool.pageDescription ?? tool.description}
              </Text>
            </Stack>
          </Card>
        ))}
      </SimpleGrid>
    </Stack>
  )
}
