import { Anchor } from '@mantine/core'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { helpTopicOf } from '../../lib/help'
import { HelpPreview } from '../HelpPreview'

/**
 * A link inside a section's text: in-app through the router, anything else
 * in a new tab. A link to a help article previews it on hover.
 */
export function SectionLink({ to, children }: { to: string; children: ReactNode }) {
  if (/^https?:/.test(to)) {
    return (
      <Anchor href={to} target="_blank" rel="noopener noreferrer" inherit>
        {children}
      </Anchor>
    )
  }
  return (
    <HelpPreview topic={helpTopicOf(to) ?? ''}>
      <Anchor component={Link} to={to} inherit>
        {children}
      </Anchor>
    </HelpPreview>
  )
}
