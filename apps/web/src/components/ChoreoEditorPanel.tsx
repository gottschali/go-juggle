import {
  choreoPointAt,
  expandChoreo,
  simplifyChoreo,
  SIMPLIFY_TOLERANCE_CM,
  type EventChoreo,
  type SimThrow,
  type Vec3,
} from '@gojuggle/animator-core'
import {
  insertChoreoVia,
  removeChoreoVia,
  withChoreoPoint,
  type ChoreoPointRef,
  type ViaPath,
} from '@gojuggle/animator-react'
import {
  Button,
  Group,
  NumberInput,
  SegmentedControl,
  Stack,
  Switch,
  Text,
  Tooltip,
} from '@mantine/core'
import { dangerColor } from '../colors'
import {
  eventPeriod,
  midpoint,
  mirrorHandOnto,
  mirrorShift,
  pointLabel,
  sharedChoreo,
  withMirror,
} from '../lib/choreoEditing'
import { AddIcon, CopyIcon, DeleteIcon, SimplifyIcon } from '../icons'

/**
 * The choreography editor's tools beside the scene, where points are
 * dragged: the selected point's place in numbers, adding a point to the
 * way it is on or removing it, keeping the hands symmetric, giving
 * every event of the pattern its own slot, and dropping the points that
 * don't shape the way. The host keeps the document and the selection; the
 * scene (PatternAnimator's choreoEdit) is where they are dragged.
 */
export function ChoreoEditorPanel({
  doc,
  selected,
  onChange,
  mirror,
  onMirrorChange,
  fullPeriod,
  throws,
}: {
  doc: EventChoreo
  selected: ChoreoPointRef | null
  onChange: (doc: EventChoreo, selected: ChoreoPointRef | null) => void
  /**
   * Whether the hands are kept symmetric: a change to one hand is made to
   * the same event of the other too (symmetryOf: on by default for a
   * symmetric pattern moved symmetrically).
   */
  mirror: boolean
  onMirrorChange: (on: boolean) => void
  /** The pattern's full period in beats, for points for each event; leave out to not offer it. */
  fullPeriod?: number
  /** The pattern's throws over its full period, for copying one hand onto the other; leave out to not offer it. */
  throws?: SimThrow[]
}) {
  const pos = selected ? choreoPointAt(doc, selected) : undefined
  // how far apart the two hands' sides of a symmetric pattern are, in slots
  const shift = throws ? mirrorShift(doc, throws) : null
  const change = (next: EventChoreo, sel: ChoreoPointRef | null, at: ChoreoPointRef = sel!) =>
    onChange(at ? withMirror(next, at, mirror, shift ?? 0) : next, sel)

  const setAxis = (axis: 0 | 1 | 2, value: number | string) => {
    if (!selected || !pos || typeof value !== 'number' || !Number.isFinite(value)) return
    const p: Vec3 = [pos[0], pos[1], pos[2]]
    p[axis] = value
    change(withChoreoPoint(doc, selected, p), selected)
  }
  // A point after the selected one, halfway to the next on its way.
  const addAfter = (sel: ChoreoPointRef) => {
    const e = doc.events[sel.hand]?.[sel.slot]
    if (!e) return
    const slots = doc.events[sel.hand]
    const nextCat = slots[(sel.slot + 1) % slots.length].cat
    let path: ViaPath
    let index: number
    let a: Vec3
    let b: Vec3
    if (sel.kind === 'cat') {
      ;[path, index, a, b] = ['carryVia', 0, e.cat, e.carryVia[0] ?? e.thr]
    } else if (sel.kind === 'thr') {
      ;[path, index, a, b] = ['emptyVia', 0, e.thr, e.emptyVia[0] ?? nextCat]
    } else {
      path = sel.kind
      index = sel.index + 1
      a = e[path][sel.index]
      b = path === 'carryVia' ? (e.carryVia[index] ?? e.thr) : (e.emptyVia[index] ?? nextCat)
    }
    const added = { hand: sel.hand, slot: sel.slot, kind: path, index }
    change(insertChoreoVia(doc, sel, path, index, midpoint(a, b)), added)
  }
  const remove = (sel: ChoreoPointRef) => {
    if (sel.kind !== 'carryVia' && sel.kind !== 'emptyVia') return
    const next = removeChoreoVia(doc, { ...sel, kind: sel.kind })
    change(next, null, sel)
  }
  // Whether a change moves every event sharing a slot or only its own: the
  // movement gets a slot per event, and gives them back while they are alike.
  const spread = fullPeriod ? eventPeriod(doc, fullPeriod) : doc.period
  const canShare = sharedChoreo(doc).period !== doc.period
  const scope =
    spread !== doc.period || canShare || doc.events[0].length > 1
      ? { value: spread !== doc.period ? 'shared' : 'each', spread, canShare }
      : null

  return (
    <Stack gap="xs">
      {selected && pos ? (
        <Stack gap={4}>
          <Text size="xs" fw={600}>
            {pointLabel(selected)}
          </Text>
          <Group gap={4} wrap="nowrap">
            {(['x', 'y', 'z'] as const).map((axisLabel, axis) => (
              <NumberInput
                key={axisLabel}
                size="xs"
                w={78}
                leftSection={
                  <Text size="xs" c="dimmed">
                    {axisLabel}
                  </Text>
                }
                value={Math.round(pos[axis] * 10) / 10}
                step={1}
                onChange={(v) => setAxis(axis as 0 | 1 | 2, v)}
                hideControls
                aria-label={`Selected point ${axisLabel} (cm)`}
              />
            ))}
          </Group>
          <Group gap={6}>
            <Button
              size="xs"
              variant="light"
              leftSection={<AddIcon size={12} />}
              onClick={() => addAfter(selected)}
            >
              {selected.kind === 'cat'
                ? 'Add carry via'
                : selected.kind === 'thr'
                  ? 'Add empty via'
                  : 'Add point'}
            </Button>
            {selected.kind === 'carryVia' || selected.kind === 'emptyVia' ? (
              <Button
                size="xs"
                variant="subtle"
                color={dangerColor}
                leftSection={<DeleteIcon size={12} />}
                onClick={() => remove(selected)}
              >
                Remove
              </Button>
            ) : null}
          </Group>
        </Stack>
      ) : null}
      <Switch
        size="xs"
        checked={mirror}
        onChange={(e) => onMirrorChange(e.currentTarget.checked)}
        label={
          <Group gap={4} wrap="nowrap">
            Keep the hands symmetric
            {shift !== null ? (
              <Text span size="xs" c="dimmed">
                (the pattern is symmetric)
              </Text>
            ) : null}
          </Group>
        }
      />
      {scope ? (
        <Tooltip
          label={
            scope.canShare || scope.value === 'shared'
              ? 'Each event: a change moves only the event it is on, as one hold of a trick. All alike: the events share their points, as in a style.'
              : "The events' points differ now: they can share again once they are the same."
          }
          multiline
          w={260}
        >
          <Group gap={6} wrap="nowrap">
            <Text size="xs" style={{ whiteSpace: 'nowrap' }}>
              Points for
            </Text>
            <SegmentedControl
              size="xs"
              aria-label="Points for"
              value={scope.value}
              onChange={(v) =>
                v === 'each'
                  ? onChange(expandChoreo(doc, scope.spread), null)
                  : onChange(sharedChoreo(doc), null)
              }
              data={[
                {
                  value: 'shared',
                  label: 'All events alike',
                  disabled: scope.value === 'each' && !scope.canShare,
                },
                { value: 'each', label: 'Each event' },
              ]}
            />
          </Group>
        </Tooltip>
      ) : null}
      <Group gap={6}>
        <Tooltip
          label={`Drops the points within ${SIMPLIFY_TOLERANCE_CM} cm of the line between their neighbours and rounds the rest to the centimetre`}
          multiline
          w={240}
        >
          <Button
            size="compact-xs"
            variant="default"
            leftSection={<SimplifyIcon size={12} />}
            onClick={() => onChange(simplifyChoreo(doc), null)}
          >
            Simplify
          </Button>
        </Tooltip>
      </Group>
      {throws ? (
        <Tooltip
          label={
            'Copies one side over the other, symmetrically: for a trick right on one side only.' +
            (shift === null
              ? ' This movement needs its points for each event first, or the pattern is not symmetric.'
              : shift
                ? ` The sides are ${shift} slot${shift === 1 ? '' : 's'} apart.`
                : '')
          }
          multiline
          w={240}
        >
          {/* a wrapper, so the tooltip shows on disabled buttons too */}
          <Group gap={6}>
            {(['Right', 'Left'] as const).map((name, from) => (
              <Button
                key={name}
                size="compact-xs"
                variant="default"
                leftSection={<CopyIcon size={12} />}
                disabled={shift === null}
                onClick={() =>
                  shift !== null && onChange(mirrorHandOnto(doc, from as 0 | 1, shift), null)
                }
              >
                {name} onto {name === 'Right' ? 'left' : 'right'}
              </Button>
            ))}
          </Group>
        </Tooltip>
      ) : null}
    </Stack>
  )
}
