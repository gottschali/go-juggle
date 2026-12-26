import { ActionIcon, Anchor, Badge, Group, Select, Stack, Text } from '@mantine/core'
import { DeleteIcon } from '../icons'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { AddButton } from './AddButton'
import { ErrorText } from './ErrorAlert'
import { addTrickReference, removeTrickReference, trickLabel, trickQueries } from '../api/tricks'
import type { ReferenceKind, Trick, TrickReference } from '../api/types'
import { useReadableTrickOptions } from '../hooks/useReadableTrickOptions'
import { CreatableSelect } from './CreatableSelect'
import { TrickSearchModal } from './TrickSearchModal'
import { uuidv7 } from '../lib/uuid'
import { trickHref } from '../lib/routes'
import { neutralColor } from '../colors'
import { EditableSectionTitle, SectionTitle } from './TrickSectionTitle'
import { useTranslation } from 'react-i18next'
import i18next from 'i18next'
import { noun } from '../lib/noun'

/**
 * How a trick's references are grouped on its page. A reference shows on
 * both its tricks: as stored on the one that holds it (outgoing), and as
 * a backlink on the other (incoming), named from that side.
 */
const referenceGroups: { label: string; matches: (r: TrickReference) => boolean }[] = [
  {
    get label() {
      return noun('prerequisite', 2, 'title')
    },
    matches: (r) => r.kind === 'prerequisite' && r.direction === 'outgoing',
  },
  {
    get label() {
      return i18next.t('tricks.references.leads')
    },
    matches: (r) => r.kind === 'prerequisite' && r.direction === 'incoming',
  },
  {
    get label() {
      return noun('variation', 2, 'title')
    },
    matches: (r) => r.kind === 'variation' && r.direction === 'outgoing',
  },
  {
    get label() {
      return i18next.t('tricks.references.variationOf')
    },
    matches: (r) => r.kind === 'variation' && r.direction === 'incoming',
  },
  // Symmetric: either way round, it's one relation.
  {
    get label() {
      return i18next.t('common.related')
    },
    matches: (r) => r.kind === 'related',
  },
]

/**
 * The relations a trick's page can add. The inverse ones (leads to,
 * variation of) are stored on the other trick, as its prerequisite or
 * variation, so they can only point at a trick the user owns.
 */
const relationOptions: { value: string; label: string; kind: ReferenceKind; inverse: boolean }[] = [
  {
    value: 'prerequisite',
    get label() {
      return noun('prerequisite', 1, 'title')
    },
    kind: 'prerequisite',
    inverse: false,
  },
  {
    value: 'leads-to',
    get label() {
      return i18next.t('tricks.references.leads')
    },
    kind: 'prerequisite',
    inverse: true,
  },
  {
    value: 'variation',
    get label() {
      return noun('variation', 1, 'title')
    },
    kind: 'variation',
    inverse: false,
  },
  {
    value: 'variation-of',
    get label() {
      return i18next.t('tricks.references.variationOf')
    },
    kind: 'variation',
    inverse: true,
  },
  {
    value: 'related',
    get label() {
      return i18next.t('common.related')
    },
    kind: 'related',
    inverse: false,
  },
]

function AddReferenceForm({ trickId }: { trickId: string }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [relation, setRelation] = useState(relationOptions[0])
  const [target, setTarget] = useState<Trick | null>(null)
  const [communitySearch, setCommunitySearch] = useState<string>()
  const tricks = useReadableTrickOptions(relation.inverse).filter((trick) => trick.id !== trickId)

  const add = useMutation({
    mutationFn: (otherId: string) =>
      relation.inverse
        ? addTrickReference(otherId, { id: uuidv7(), toTrickId: trickId, kind: relation.kind })
        : addTrickReference(trickId, { id: uuidv7(), toTrickId: otherId, kind: relation.kind }),
    onSuccess: () => {
      setTarget(null)
      queryClient.invalidateQueries({ queryKey: trickQueries.all() })
    },
    meta: { showsError: true },
  })

  const options = tricks.map((trick) => ({
    value: trick.id,
    label: trickLabel(trick),
    siteswap: trick.siteswap,
  }))

  return (
    <Stack gap={4}>
      <Group gap={4}>
        <Select
          size="xs"
          w={130}
          aria-label={noun('relation', 1, 'title')}
          value={relation.value}
          onChange={(v) => {
            const next = relationOptions.find((o) => o.value === v) ?? relationOptions[0]
            setRelation(next)
            // An inverse relation only offers owned tricks.
            if (next.inverse && !target?.owned) setTarget(null)
          }}
          data={relationOptions.map(({ value, label }) => ({ value, label }))}
          allowDeselect={false}
        />
        <div style={{ flex: 1, minWidth: 110 }}>
          <CreatableSelect
            aria-label={noun('relatedTrick', 1, 'title')}
            size="xs"
            placeholder={t('tricks.references.pickTrick')}
            data={options}
            value={target?.id ?? null}
            selectedLabel={target ? trickLabel(target) : undefined}
            initialLimit={32}
            onSelect={(id) => setTarget(tricks.find((trick) => trick.id === id) ?? null)}
            onCommunitySearch={relation.inverse ? undefined : setCommunitySearch}
          />
        </div>
        <AddButton
          label={t('common.add')}
          size="xs"
          variant="light"
          onClick={() => target && add.mutate(target.id)}
          loading={add.isPending}
          disabled={!target}
        />
      </Group>
      <TrickSearchModal
        opened={communitySearch !== undefined}
        onClose={() => setCommunitySearch(undefined)}
        rows={tricks.map((trick) => ({ trick }))}
        communitySearch={communitySearch}
        exclude={new Set([trickId])}
        onPick={setTarget}
      />
      <ErrorText error={add.error} />
    </Stack>
  )
}

/**
 * Prerequisites, variations, and related tricks, each linking to that
 * trick's page, including the tricks that name this one (the backlinks).
 * A reference can be removed by whoever owns the trick that holds it, in
 * edit mode only: the badges are links, and a remove button beside each
 * was easy to hit by accident.
 */
export function TrickReferences({
  trick,
  editing,
  listId,
}: {
  trick: Trick
  editing: boolean
  listId?: string
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const refsQuery = useQuery(trickQueries.references(trick.id, listId))
  const [adding, setAdding] = useState(false)
  const remove = useMutation({
    mutationFn: (ref: TrickReference) =>
      removeTrickReference(ref.direction === 'outgoing' ? trick.id : ref.trick.id, ref.id),
    // Both tricks list it.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: trickQueries.all() }),
  })
  const refs = refsQuery.data ?? []
  if (refs.length === 0 && !trick.owned) return null
  const removable = (r: TrickReference) =>
    editing && (r.direction === 'outgoing' ? trick.owned : r.trick.owned)

  return (
    <Stack gap={4}>
      {trick.owned ? (
        <EditableSectionTitle
          addLabel={t('tricks.references.addRelatedTrick')}
          adding={adding}
          editing={editing}
          onToggle={() => setAdding((a) => !a)}
        >
          {noun('relatedTrick', 2, 'title')}
        </EditableSectionTitle>
      ) : (
        <SectionTitle>{noun('relatedTrick', 2, 'title')}</SectionTitle>
      )}
      {referenceGroups.map(({ label, matches }) => {
        // A related pair stored both ways shows once.
        const inGroup = refs
          .filter(matches)
          .filter((r, i, all) => all.findIndex((o) => o.trick.id === r.trick.id) === i)
        if (inGroup.length === 0) return null
        return (
          <Group key={label} gap={4} align="baseline">
            <Text size="xs" c="dimmed" w={100}>
              {label}
            </Text>
            {inGroup.map((r) => (
              <Badge
                key={r.id}
                tt="none"
                rightSection={
                  removable(r) ? (
                    <ActionIcon
                      size="xs"
                      variant="transparent"
                      color={neutralColor}
                      aria-label={t('tricks.references.removeTrickLabel', {
                        trickLabel: trickLabel(r.trick, trick.prop),
                      })}
                      onClick={() => remove.mutate(r)}
                    >
                      <DeleteIcon size={10} />
                    </ActionIcon>
                  ) : null
                }
              >
                <Anchor
                  component={Link}
                  to={trickHref(
                    r.trick.id,
                    r.trick.community ? undefined : listId,
                    r.trick.prop ? undefined : trick.prop,
                  )}
                  size="xs"
                  inherit
                  c="inherit"
                >
                  {trickLabel(r.trick, trick.prop)}
                </Anchor>
              </Badge>
            ))}
          </Group>
        )
      })}
      {refs.length === 0 && editing ? (
        <Text size="xs" c="dimmed">
          {t('common.noEntityYet', { entity: noun('link', 0) })}
        </Text>
      ) : null}
      {trick.owned && (editing || adding) ? <AddReferenceForm trickId={trick.id} /> : null}
    </Stack>
  )
}

/**
 * The user's other tricks for the same pattern: 1663 and 6631 are one
 * throw sequence, so each is worth a link from the other. The trick's menu
 * has the merge (MergeWithTricksModal), which starts from these.
 * Nothing to show for a trick without a siteswap, or one the user keeps
 * only once.
 */
export function SamePatternTricks({ trick }: { trick: Trick }) {
  const { t } = useTranslation()
  const patternQuery = useQuery({
    ...trickQueries.pattern(trick.id),
    enabled: Boolean(trick.siteswap),
  })
  const others = (patternQuery.data?.tricks ?? []).filter((t) => t.id !== trick.id)
  if (others.length === 0) return null

  return (
    <Stack gap={4}>
      <Group gap={4}>
        <SectionTitle>{t('tricks.references.pattern')}</SectionTitle>
      </Group>
      <Group gap={4} align="baseline">
        <Text size="xs" c="dimmed" w={100}>
          {patternQuery.data?.pattern}
        </Text>
        {others.map((t) => (
          <Badge key={t.id} tt="none">
            {/* The badge's own text colour: the link colour on the badge's fails contrast. */}
            <Anchor
              component={Link}
              to={trickHref(t.id, undefined, t.prop ? undefined : trick.prop)}
              size="xs"
              inherit
              c="inherit"
            >
              {trickLabel(t, trick.prop)}
            </Anchor>
          </Badge>
        ))}
      </Group>
    </Stack>
  )
}
