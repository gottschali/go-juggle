import { Button, Menu, Stack, Text } from '@mantine/core'
import { DropdownIcon } from '../icons'
import { PATTERN_SITES } from '../lib/patternSites'

/**
 * A menu of other juggling sites to open a siteswap in (passist, Juggling
 * Lab, Juggling Records, the Juggle Wiki), each in a new tab. For the app's
 * own pages on a pattern, link to them directly instead.
 */
export function OpenPatternIn({ pattern, jugglers = 1 }: { pattern: string; jugglers?: number }) {
  return (
    <Menu position="bottom-end">
      <Menu.Target>
        <Button variant="default" size="xs" rightSection={<DropdownIcon size={12} />}>
          Open in
        </Button>
      </Menu.Target>
      <Menu.Dropdown>
        {PATTERN_SITES.map((site) => (
          <Menu.Item
            key={site.id}
            component="a"
            href={site.href(pattern, jugglers)}
            target="_blank"
            rel="noreferrer"
          >
            <Stack gap={0}>
              <Text size="sm">{site.name}</Text>
              <Text size="xs" c="dimmed">
                {site.description}
              </Text>
            </Stack>
          </Menu.Item>
        ))}
      </Menu.Dropdown>
    </Menu>
  )
}
