import { Anchor, Code } from '@mantine/core'
import { Link } from 'react-router-dom'

interface SiteswapLinkProps {
  pattern: string
  children?: React.ReactNode
}

/**
 * A reusable link that navigates to the siteswap info page for the given
 * pattern. SiteswapInfoPanel reads the `?pattern=` query param on mount.
 */
export function SiteswapLink({ pattern, children }: SiteswapLinkProps) {
  if (!pattern) return null
  return (
    <Anchor component={Link} to={`/apps/info?pattern=${encodeURIComponent(pattern)}`}>
      {children ?? <Code>{pattern}</Code>}
    </Anchor>
  )
}
