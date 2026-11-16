import {
  ActionIcon,
  Anchor,
  Badge,
  Button,
  Group,
  Select,
  Stack,
  Text,
  Tooltip,
} from '@mantine/core'
import { DeleteIcon, MergeIcon } from '../icons'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ErrorText } from './ErrorAlert'
import { addTrickReference, removeTrickReference, trickLabel, trickQueries } from '../api/tricks'
import type { ReferenceKind, Trick, TrickReference } from '../api/types'
import { looseOptionsFilter } from '../lib/search'
import { uuidv7 } from '../lib/uuid'
import { trickHref } from '../lib/routes'
import { neutralColor } from '../colors'
import { EditableSectionTitle, SectionTitle } from './TrickSectionTitle'
import { MergeTricksModal } from './MergeTricksModal'

/**
 * How a trick's references are grouped on its page. A reference shows on
 * both its tricks: as stored on the one that holds it (outgoing), and as
 * a backlink on the other (incoming), named from that side.
 */
const referenceGroups: { label: string; matches: (r: TrickReference) => boolean }[] = [
  {
    label: 'Prerequisites',
    matches: (r) => r.kind === 'prerequisite' && r.direction === 'outgoing',
  },
  { label: 'Leads to', matches: (r) => r.kind === 'prerequisite' && r.direction === 'incoming' },
  { label: 'Variations', matches: (r) => r.kind === 'variation' && r.direction === 'outgoing' },
  { label: 'Variation of', matches: (r) => r.kind === 'variation' && r.direction === 'incoming' },
  // Symmetric: either way round, it's one relation.
  { label: 'Related', matches: (r) => r.kind === 'related' },
]

/**
 * The relations a trick's page can add. The inverse ones (leads to,
 * variation of) are stored on the other trick, as its prerequisite or
 * variation, so they can only point at a trick the user owns.
 */
const relationOptions: { value: string; label: string; kind: ReferenceKind; inverse: boolean }[] = [
  { value: 'prerequisite', label: 'Prerequisite', kind: 'prerequisite', inverse: false },
  { value: 'leads-to', label: 'Leads to', kind: 'prerequisite', inverse: true },
  { value: 'variation', label: 'Variation', kind: 'variation', inverse: false },
  { value: 'variation-of', label: 'Variation of', kind: 'variation', inverse: true },
  { value: 'related', label: 'Related', kind: 'related', inverse: false },
]

function AddReferenceForm({ trickId }: { trickId: string }) {
  const queryClient = useQueryClient()
  const tricksQuery = useQuery(trickQueries.readable())
  const [relation, setRelation] = useState(relationOptions[0])
  const [target, setTarget] = useState<string | null>(null)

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

  const options = (tricksQuery.data ?? [])
    .filter((t) => t.id !== trickId && (!relation.inverse || t.owned))
    .map((t) => ({ value: t.id, label: trickLabel(t) }))

  return (
    <Stack gap={4}>
      <Group gap={4}>
        <Select
          size="xs"
          w={130}
          aria-label="Relation"
          value={relation.value}
          onChange={(v) => {
            const next = relationOptions.find((o) => o.value === v) ?? relationOptions[0]
            setRelation(next)
            // An inverse relation only offers owned tricks.
            if (next.inverse && !tricksQuery.data?.find((t) => t.id === target)?.owned)
              setTarget(null)
          }}
          data={relationOptions.map(({ value, label }) => ({ value, label }))}
          allowDeselect={false}
        />
        <Select
          aria-label="Related trick"
          size="xs"
          placeholder="Pick a trick"
          searchable
          filter={looseOptionsFilter}
          limit={50}
          nothingFoundMessage={
            relation.inverse ? 'No matching trick of yours' : 'No matching trick'
          }
          data={options}
          value={target}
          onChange={setTarget}
          flex={1}
          miw={160}
        />
        <Button
          size="xs"
          variant="light"
          onClick={() => target && add.mutate(target)}
          loading={add.isPending}
          disabled={!target}
        >
          Add
        </Button>
      </Group>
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
export function TrickReferences({ trick, editing }: { trick: Trick; editing: boolean }) {
  const queryClient = useQueryClient()
  const refsQuery = useQuery(trickQueries.references(trick.id))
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
          addLabel="Add a related trick"
          adding={adding}
          editing={editing}
          onToggle={() => setAdding((a) => !a)}
        >
          Related tricks
        </EditableSectionTitle>
      ) : (
        <SectionTitle>Related tricks</SectionTitle>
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
                      aria-label={`Remove ${trickLabel(r.trick)}`}
                      onClick={() => remove.mutate(r)}
                    >
                      <DeleteIcon size={10} />
                    </ActionIcon>
                  ) : null
                }
              >
                <Anchor component={Link} to={trickHref(r.trick.id)} size="xs" inherit c="inherit">
                  {trickLabel(r.trick)}
                </Anchor>
              </Badge>
            ))}
          </Group>
        )
      })}
      {refs.length === 0 && editing ? (
        <Text size="xs" c="dimmed">
          None yet.
        </Text>
      ) : null}
      {trick.owned && (editing || adding) ? <AddReferenceForm trickId={trick.id} /> : null}
    </Stack>
  )
}

/**
 * The user's other tricks for the same pattern: 1663 and 6631 are one
 * throw sequence, so each is worth a link from the other, and the owner can
 * merge them into one (MergeTricksModal, as the library's duplicates do).
 * Nothing to show for a trick without a siteswap, or one the user keeps
 * only once.
 */
export function SamePatternTricks({ trick }: { trick: Trick }) {
  const navigate = useNavigate()
  const [merging, setMerging] = useState(false)
  const patternQuery = useQuery({
    ...trickQueries.pattern(trick.id),
    enabled: Boolean(trick.siteswap),
  })
  const others = (patternQuery.data?.tricks ?? []).filter((t) => t.id !== trick.id)
  if (others.length === 0) return null

  return (
    <Stack gap={4}>
      <Group gap={4}>
        <SectionTitle>Same pattern</SectionTitle>
        {trick.owned ? (
          <Tooltip label="Merge these tricks into one">
            <ActionIcon
              size="sm"
              color={neutralColor}
              aria-label="Merge the tricks of this pattern"
              onClick={() => setMerging(true)}
            >
              <MergeIcon size={14} />
            </ActionIcon>
          </Tooltip>
        ) : null}
      </Group>
      <Group gap={4} align="baseline">
        <Text size="xs" c="dimmed" w={100}>
          {patternQuery.data?.pattern}
        </Text>
        {others.map((t) => (
          <Badge key={t.id} tt="none">
            {/* The badge's own text colour: the link colour on the badge's fails contrast. */}
            <Anchor component={Link} to={trickHref(t.id)} size="xs" inherit c="inherit">
              {trickLabel(t)}
            </Anchor>
          </Badge>
        ))}
      </Group>
      {merging ? (
        <MergeTricksModal
          opened
          tricks={[trick, ...others]}
          pattern={patternQuery.data?.pattern}
          onClose={() => setMerging(false)}
          // The trick kept may be another: this page's trick is gone then.
          onMerged={(kept) => {
            if (kept.id !== trick.id) void navigate(trickHref(kept.id), { replace: true })
          }}
        />
      ) : null}
    </Stack>
  )
}
