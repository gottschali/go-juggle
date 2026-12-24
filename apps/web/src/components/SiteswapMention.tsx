import { Stack, Text } from '@mantine/core'
import { HoverPreview } from './HoverPreview'
import { PatternPreview } from './PatternPreview'
import { SiteswapLink } from './SiteswapLink'

/**
 * A siteswap named in running text, as a blog post or help article writes
 * `[531](siteswap:531)`: a link to the pattern's info page, with its
 * animation in a card once the mouse rests on it (HoverPreview). `text` is
 * what the link says, the pattern itself where it is left out. For a
 * pattern listed apart from the text, use SiteswapLink.
 */
export function SiteswapMention({ pattern, text }: { pattern: string; text?: string }) {
  return (
    <HoverPreview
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
    </HoverPreview>
  )
}
