import { ActionIcon, Tooltip } from '@mantine/core'
import { Link } from 'react-router-dom'
import { neutralColor } from '../colors'
import { HelpIcon } from '../icons'
import { helpHref } from '../lib/routes'
import type { HelpTopic } from '../pages/HelpPage'

/**
 * A question mark beside a heading, linking to the help article about it:
 * what lists are for, what a bar reads, ... The label says what the
 * article covers, so hovering is often enough.
 */
export function HelpLink({
  topic,
  label,
  size = 14,
}: {
  topic: HelpTopic
  label: string
  size?: number
}) {
  return (
    <Tooltip label={label} multiline w={260} openDelay={300}>
      <ActionIcon
        component={Link}
        to={helpHref(topic)}
        size="sm"
        variant="subtle"
        color={neutralColor}
        aria-label={`Help: ${label}`}
      >
        <HelpIcon size={size} />
      </ActionIcon>
    </Tooltip>
  )
}
