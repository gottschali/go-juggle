import { HoverCard, Stack, Text } from '@mantine/core'
import { PatternPreview } from './PatternPreview'
import { SiteswapLink } from './SiteswapLink'

/**
 * A siteswap named in running text, as a blog post or help article writes
 * `[531](siteswap:531)`: a link to the pattern's info page, with its
 * animation in a card on hover or focus. `text` is what the link says, the
 * pattern itself where it is left out. For a pattern listed apart from the
 * text, use SiteswapLink.
 */
export function SiteswapMention({ pattern, text }: { pattern: string; text?: string }) {
  return (
    <HoverCard width={160} shadow="md" withinPortal openDelay={150} position="top">
      <HoverCard.Target>
        <span>
          <SiteswapLink pattern={pattern}>
            {text && text !== pattern ? text : undefined}
          </SiteswapLink>
        </span>
      </HoverCard.Target>
      <HoverCard.Dropdown>
        <Stack align="center" gap={4}>
          <PatternPreview pattern={pattern} size={128} />
          <Text size="xs" c="dimmed">
            {pattern}
          </Text>
        </Stack>
      </HoverCard.Dropdown>
    </HoverCard>
  )
}
