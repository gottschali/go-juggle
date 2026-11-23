import { Anchor, Code } from '@mantine/core'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { OpenPatternIn } from './OpenPatternIn'

interface SiteswapLinkProps {
  pattern: string
  children?: React.ReactNode
}

/**
 * A reusable link that navigates to the siteswap info page for the given
 * pattern. SiteswapInfoPanel reads the `?pattern=` query param on mount.
 * A right click (a long press on some phones, Shift+F10 on the keyboard) opens
 * the "Open in" menu to send the pattern to another app or site.
 */
export function SiteswapLink({ pattern, children }: SiteswapLinkProps) {
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null)
  if (!pattern) return null
  return (
    <>
      <Anchor
        component={Link}
        to={`/apps/info?pattern=${encodeURIComponent(pattern)}`}
        onContextMenu={(event: React.MouseEvent) => {
          event.preventDefault()
          setMenuAt({ x: event.clientX, y: event.clientY })
        }}
      >
        {children ?? <Code>{pattern}</Code>}
      </Anchor>
      {menuAt ? (
        <OpenPatternIn pattern={pattern} at={{ ...menuAt, onClose: () => setMenuAt(null) }} />
      ) : null}
    </>
  )
}
