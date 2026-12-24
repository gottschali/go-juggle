import { Loader, Stack, Text } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import type { ReactElement } from 'react'
import { useTranslation } from 'react-i18next'
import { trickLabel, trickQueries } from '../api/tricks'
import type { Trick } from '../api/types'
import { fromTrickAnimation, trickAnimatorProp } from '../lib/animatorSettings'
import { MAX_DIFFICULTY } from '../lib/trickFilter'
import { HoverPreview } from './HoverPreview'
import { PatternPreview } from './PatternPreview'

interface TrickPreviewProps {
  /** The trick the link opens. */
  trickId: string
  /** The list the trick was reached from, for a trick shared through a list. */
  listId?: string
  /** The trick itself where the caller has it (a table row), so the preview needs no fetch. */
  trick?: Trick
  children: ReactElement
}

/**
 * Wraps a link to a trick, so that resting the mouse on it (or tabbing to
 * it) previews the trick in a card: its name, its pattern animated as the
 * trick is juggled, its prop count, difficulty and description. On a touch
 * screen there is no preview and a tap just follows the link. The child
 * must take a ref, such as an Anchor. Without `trick`, the trick is fetched
 * once the card opens.
 *
 * For a pattern named in text with no trick behind it, use SiteswapMention.
 */
export function TrickPreview({ trickId, listId, trick, children }: TrickPreviewProps) {
  return (
    <HoverPreview label={<TrickPreviewCard trickId={trickId} listId={listId} trick={trick} />}>
      {children}
    </HoverPreview>
  )
}

/** The card's contents, rendered only while it is open. */
function TrickPreviewCard({ trickId, listId, trick }: Omit<TrickPreviewProps, 'children'>) {
  const { t } = useTranslation()
  const query = useQuery({ ...trickQueries.detail(trickId, listId), enabled: !trick })
  const shown = trick ?? query.data
  if (!shown) return query.isError ? null : <Loader size="xs" />
  const facts = [
    shown.props != null ? t('common.countProps', { count: shown.props }) : null,
    shown.difficulty != null
      ? t('common.difficultyNM', { n: shown.difficulty, m: MAX_DIFFICULTY })
      : null,
  ].filter(Boolean)
  return (
    <Stack align="center" gap={4} maw={240}>
      <Text size="sm" fw={600} ta="center" style={{ overflowWrap: 'anywhere' }}>
        {trickLabel(shown)}
      </Text>
      {shown.siteswap ? (
        <>
          <PatternPreview
            pattern={shown.siteswap}
            motion={fromTrickAnimation(shown.animation, shown.prop)}
            prop={trickAnimatorProp(shown.animation, shown.prop)}
            size={128}
          />
          {shown.name ? <Text size="xs">{shown.siteswap}</Text> : null}
        </>
      ) : null}
      {facts.length > 0 ? (
        <Text size="xs" c="dimmed">
          {facts.join(' · ')}
        </Text>
      ) : null}
      {shown.description ? (
        <Text size="xs" lineClamp={3}>
          {shown.description}
        </Text>
      ) : null}
    </Stack>
  )
}
