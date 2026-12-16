import { ActionIcon } from '@mantine/core'
import { Link } from 'react-router-dom'
import { neutralColor } from '../colors'
import { HelpIcon } from '../icons'
import { helpHref } from '../lib/routes'
import type { HelpTopic } from '../pages/HelpPage'
import { HelpPreview } from './HelpPreview'
import { useTranslation } from 'react-i18next'

/**
 * A question mark beside a heading, linking to the help article about it:
 * what lists are for, what a bar reads, ... The label is its accessible
 * name, saying what the article covers here; resting the mouse on it
 * previews the article (HelpPreview), so hovering is often enough.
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
  const { t } = useTranslation()
  return (
    <HelpPreview topic={topic}>
      <ActionIcon
        component={Link}
        to={helpHref(topic)}
        size="sm"
        color={neutralColor}
        aria-label={t('help.helpLabel', 'Help: {{label}}', { label })}
      >
        <HelpIcon size={size} />
      </ActionIcon>
    </HelpPreview>
  )
}
