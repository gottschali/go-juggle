import { Stack, Text, Tooltip } from '@mantine/core'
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
  // A Tooltip, not a HoverCard: a HoverCard marks its target as opening a
  // dialog, which a plain span around a link may not say. It is a card
  // rather than a label, so it takes the page's colors instead of the
  // tooltip's inverted ones.
  return (
    <Tooltip
      withinPortal
      openDelay={150}
      position="top"
      styles={{
        tooltip: {
          '--tooltip-bg': 'var(--mantine-color-body)',
          '--tooltip-color': 'var(--mantine-color-text)',
          border: '1px solid var(--mantine-color-default-border)',
          boxShadow: 'var(--mantine-shadow-md)',
        },
      }}
      label={
        <Stack align="center" gap={4}>
          <PatternPreview pattern={pattern} size={128} />
          <Text size="xs">{pattern}</Text>
        </Stack>
      }
    >
      <span>
        <SiteswapLink pattern={pattern}>{text && text !== pattern ? text : undefined}</SiteswapLink>
      </span>
    </Tooltip>
  )
}
