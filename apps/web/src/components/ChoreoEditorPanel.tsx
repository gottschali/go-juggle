import {
  choreoPointAt,
  expandChoreo,
  lcm,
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
import { Button, Group, NumberInput, Stack, Switch, Text } from '@mantine/core'
import { dangerColor } from '../colors'
import { midpoint, mirrorHandOnto, mirrorShift, pointLabel, withMirror } from '../lib/choreoEditing'
import { AddIcon, DeleteIcon, MirrorIcon, SimplifyIcon, SpreadEventsIcon } from '../icons'

/** The beats a movement takes to give every event of a pattern of `fullPeriod` beats its own slot. */
const eventPeriod = (doc: EventChoreo, fullPeriod: number) => lcm(lcm(doc.period, fullPeriod), 2)

/**
 * The choreography editor's tools beside the scene, where points are
 * dragged: the selected point's place in numbers, adding a point to the
 * way it is on or removing it, editing both hands as mirror images, giving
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
   * Whether a change to one hand is made to the other too, mirrored, onto
   * the same event of the other hand (symmetryOf: on by default for a
   * symmetric pattern).
   */
  mirror: boolean
  onMirrorChange: (on: boolean) => void
  /** The pattern's full period in beats, for a slot per event; leave out to not offer it. */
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
  const spread = fullPeriod ? eventPeriod(doc, fullPeriod) : doc.period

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
      ) : (
        <Text size="xs" c="dimmed">
          Click or drag a point to select it, then add points to shape its way or remove them.
        </Text>
      )}
      <Switch
        size="xs"
        checked={mirror}
        onChange={(e) => onMirrorChange(e.currentTarget.checked)}
        label={
          <Group gap={4} wrap="nowrap">
            <MirrorIcon size={14} />
            Both hands as mirror images
            {shift !== null ? (
              <Text span size="xs" c="dimmed">
                (the pattern is symmetric)
              </Text>
            ) : null}
          </Group>
        }
      />
      {throws ? (
        <Group gap={6}>
          {(['Right', 'Left'] as const).map((name, from) => (
            <Button
              key={name}
              size="xs"
              variant="default"
              leftSection={<MirrorIcon size={12} />}
              disabled={shift === null}
              onClick={() =>
                shift !== null && onChange(mirrorHandOnto(doc, from as 0 | 1, shift), null)
              }
            >
              {name} hand onto {name === 'Right' ? 'left' : 'right'}
            </Button>
          ))}
        </Group>
      ) : null}
      <Group gap={6}>
        {fullPeriod ? (
          <Button
            size="xs"
            variant="default"
            leftSection={<SpreadEventsIcon size={12} />}
            disabled={spread === doc.period}
            onClick={() => onChange(expandChoreo(doc, spread), null)}
          >
            A slot per event
          </Button>
        ) : null}
        <Button
          size="xs"
          variant="default"
          leftSection={<SimplifyIcon size={12} />}
          onClick={() => onChange(simplifyChoreo(doc), null)}
        >
          Simplify
        </Button>
      </Group>
      <Text size="xs" c="dimmed">
        A slot per event gives each of the pattern&apos;s events its own points, where the props
        that share one need different ways. Simplify drops the points within {SIMPLIFY_TOLERANCE_CM}{' '}
        cm of the line between their neighbours and rounds the rest to the centimetre.
        {throws ? (
          <>
            {' '}
            Right hand onto left (or back) copies one side over the other, mirrored, where the
            pattern is symmetric: for a trick right on one side only.
            {shift === null
              ? ' This movement needs a slot per event first, or the pattern is not symmetric.'
              : shift
                ? ` The sides are ${shift} slot${shift === 1 ? '' : 's'} apart.`
                : ''}
          </>
        ) : null}
      </Text>
    </Stack>
  )
}
