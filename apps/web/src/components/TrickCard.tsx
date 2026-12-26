import { Anchor, Badge, Group, Stack, Text } from '@mantine/core'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { trickLabel } from '../api/tricks'
import { formatPassingInterface, looksLikePassing } from '../lib/passingInterface'
import type { PropKind } from '../lib/props'
import { timeAgo } from '../lib/relativeTime'
import { trickHref } from '../lib/routes'
import { MAX_DIFFICULTY, type TrickRow } from '../lib/trickFilter'
import { PickedName } from './PickedName'
import stretched from './StretchedLink.module.css'

/** One trick as a card, for the card layout of a table of tricks (the library, a list). */
export function TrickCard({
  row: { trick, lastPracticedAt },
  linked,
  picked,
  listId,
  listProp,
  tags,
  withoutLastPracticed,
  passingInterface,
  actions,
}: {
  row: TrickRow
  linked: boolean
  /** Already picked from the table this card is in. */
  picked?: boolean
  listId?: string
  /** The prop of the list the card is on, to open a trick done with anything with. */
  listProp?: PropKind
  tags?: ReactNode
  withoutLastPracticed?: boolean
  passingInterface?: string
  /** Buttons for the trick, at the end of the line of facts. */
  actions?: ReactNode
}) {
  const { t } = useTranslation()
  const facts = [
    // On a passing trick, its passes and selves need no label: PPS.
    passingInterface &&
    looksLikePassing({ passing_interface: passingInterface, props: trick.props ?? undefined })
      ? formatPassingInterface(passingInterface)
      : null,
    trick.props != null ? t('common.countProps', { count: trick.props }) : null,
    trick.difficulty != null
      ? t('common.difficultyNM', {
          n: trick.difficulty,
          m: MAX_DIFFICULTY,
        })
      : null,
    withoutLastPracticed ? null : lastPracticedAt ? timeAgo(lastPracticedAt) : 'never practiced',
  ].filter(Boolean)
  return (
    <Stack gap={4}>
      <Group gap="xs" justify="space-between" wrap="nowrap">
        {linked ? (
          // Inside a card with stretched.card, the whole card opens the trick.
          <Anchor
            component={Link}
            to={trickHref(trick.id, listId, trick.prop ? undefined : listProp)}
            size="sm"
            fw={500}
            truncate
            className={stretched.link}
          >
            {trickLabel(trick, listProp)}
          </Anchor>
        ) : picked ? (
          <PickedName trick={trick} truncate />
        ) : (
          <Text size="sm" fw={500} truncate>
            {trickLabel(trick, listProp)}
          </Text>
        )}
        {trick.siteswap ? (
          <Badge variant="outline" size="sm" tt="none" style={{ flexShrink: 0 }}>
            {trick.siteswap}
          </Badge>
        ) : null}
      </Group>
      {facts.length > 0 || actions ? (
        <Group gap="xs" justify="space-between" wrap="nowrap">
          <Text size="xs" c="dimmed">
            {facts.join(' · ')}
          </Text>
          {actions}
        </Group>
      ) : null}
      {tags}
    </Stack>
  )
}
