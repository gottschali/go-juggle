import { Button, Group, Stack, Text } from '@mantine/core'
import { useLocalStorage } from '@mantine/hooks'
import type { Rule, Selector, Sim, SimInput } from '@gojuggle/animator-core'
import { docOf, specFor, type MotionSettings } from '@gojuggle/animator-presets'
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  addressOf,
  eventsTouchedBy,
  inspectEvent,
  isAt,
  type EventAddress,
} from '../lib/eventInspect'
import { timelineFromSim, type TimelineEvent } from '../lib/eventTimeline'
import { LIBRARY_TILES, previewMotion } from '../lib/libraryTiles'
import { DwellIcon, ThrowMovesIcon } from '../icons'
import { EventInspector } from './EventInspector'
import { EventTimeline, type TimelineBadge } from './EventTimeline'
import { HandPathPlot } from './HandPathPlot'

/** A move's icon and name: its library entry's, or for ops of its own the first one's. */
function ruleLook(rule: Rule): Omit<TimelineBadge, 'rule'> {
  const tile =
    rule.mods?.length === 1 ? LIBRARY_TILES.find((t) => t.id === rule.mods![0].id) : undefined
  if (tile) return { label: tile.label, Icon: tile.Icon }
  if (rule.ops?.some((o) => o.op === 'dwell')) return { label: 'Its own dwell', Icon: DwellIcon }
  const at = rule.at?.startsWith('dwell')
    ? 'in the hold'
    : rule.at?.startsWith('empty')
      ? 'on the empty way'
      : rule.at
        ? `at the ${rule.at}`
        : ''
  const ops = (rule.ops ?? []).map((o) => o.op).join(', ') || 'a move'
  return { label: `${ops[0].toUpperCase()}${ops.slice(1)} ${at}`.trim(), Icon: ThrowMovesIcon }
}

/** A review remark on one event of the animation, picked on the timeline. */
export interface Remark {
  at: EventAddress
  text: string
}

/**
 * The animation's events under the animator: the timeline of the hands'
 * holds (EventTimeline), the picked event's inspector (EventInspector, with
 * a move to add right there), and the hands' paths flat (HandPathPlot).
 * Picking an event puts the animation at its throw (`onPick`, then
 * `onSeek`). The motion is the one the animator plays, to say what set each
 * value and which events a hovered rule touches.
 *
 * The selected hold's catch can be dragged (`onSetDwell`) to hold that
 * event longer or shorter: a dwell rule for it alone (ADR 0015).
 */
export function EventTimelinePanel({
  sim,
  input,
  motion,
  dwellPct,
  tempo,
  beatNow,
  onSeek,
  onPick,
  onAddRule,
  onSetDwell,
  onEditRule,
  hoveredRule = null,
  onTouches,
  remarks,
  onRemarksChange,
}: {
  sim: Sim
  input: SimInput
  motion: MotionSettings
  dwellPct: number
  tempo: number
  /** Where the animation is, in beats from its loop's start. */
  beatNow: () => number | null
  onSeek: (beat: number) => void
  /**
   * An event was picked: the host pauses, before the seek to its throw.
   * The event is the hold picked, its piece before the loop's start given
   * as the rest of it.
   */
  onPick: (event: TimelineEvent) => void
  /** Adds a rule to the trick's own, from the inspector. */
  onAddRule: (rule: Rule) => void
  /**
   * A hold's catch dragged on the timeline: that event alone (`select`) is
   * held `beats` of the pattern before its throw. Left out, catches can't be dragged.
   */
  onSetDwell?: (select: Selector, beats: number) => void
  /** A move's icon clicked on a hold: open that move (its index among the trick's rules). */
  onEditRule?: (rule: number) => void
  /** A rule hovered in the rules panel (its index), whose events the timeline lights. */
  hoveredRule?: number | null
  /** How many events the hovered rule touches. */
  onTouches?: (touches: { rule: number; count: number } | null) => void
  /** Review remarks on events, marked on the timeline; left out, none are offered. */
  remarks?: Remark[]
  onRemarksChange?: (remarks: Remark[]) => void
}) {
  const [selected, setSelected] = useState<string | null>(null)
  const [handPathsOn, setHandPathsOn] = useLocalStorage({
    key: 'animator-hand-paths',
    defaultValue: false,
  })
  const timeline = useMemo(() => timelineFromSim(sim, input), [sim, input])
  // The spec as PatternAnimator builds it, with the doc it came from.
  const compiled = useMemo(
    () => ({
      sim,
      input,
      motion,
      doc: docOf(motion, input.fullPeriod),
      spec: specFor(input, motion),
      trickRules: motion.rules?.length ?? 0,
    }),
    [sim, input, motion],
  )
  // the animation with a rule added, for the inspector's move pictures
  const previewOf = useCallback(
    (rule: Rule | null) =>
      previewMotion(
        input,
        { ...motion, rules: [...(motion.rules ?? []), ...(rule ? [rule] : [])] },
        dwellPct,
        tempo,
      ),
    [input, motion, dwellPct, tempo],
  )
  const picked = timeline.events.find((e) => e.id === selected)
  const inspected = useMemo(
    () => (picked ? inspectEvent(picked, compiled) : null),
    [picked, compiled],
  )
  const marked = useMemo(
    () =>
      remarks
        ? new Set(
            timeline.events
              .filter((e) => remarks.some((r) => isAt(e, r.at, compiled)))
              .flatMap((e) => [e.id, `${e.id}~`]),
          )
        : undefined,
    [timeline, compiled, remarks],
  )
  const pickedAt = picked ? addressOf(picked, compiled) : null
  const pickedRemarks =
    picked && remarks
      ? remarks.flatMap((r, i) => (isAt(picked, r.at, compiled) ? [{ r, i }] : []))
      : []
  const highlighted = useMemo(
    () =>
      hoveredRule !== null ? eventsTouchedBy(hoveredRule, timeline.events, compiled) : undefined,
    [hoveredRule, timeline, compiled],
  )
  // each event's moves, as their icons on its hold
  const badges = useMemo(() => {
    const out = new Map<string, TimelineBadge[]>()
    ;(motion.rules ?? []).forEach((rule, i) => {
      const badge = { rule: i, ...ruleLook(rule) }
      for (const id of eventsTouchedBy(i, timeline.events, compiled))
        out.set(id, [...(out.get(id) ?? []), badge])
    })
    return out
  }, [motion.rules, timeline, compiled])
  useEffect(() => {
    onTouches?.(
      hoveredRule !== null && highlighted ? { rule: hoveredRule, count: highlighted.size } : null,
    )
  }, [hoveredRule, highlighted, onTouches])

  return (
    <Stack gap={4}>
      <Group gap="xs" justify="space-between">
        <Text size="xs" fw={600} tt="uppercase" c="dimmed">
          Timeline
        </Text>
        <Button
          size="compact-xs"
          variant={handPathsOn ? 'filled' : 'default'}
          aria-pressed={handPathsOn}
          onClick={() => setHandPathsOn((on) => !on)}
        >
          Hand paths
        </Button>
      </Group>
      <EventTimeline
        model={timeline}
        beatNow={beatNow}
        selected={selected}
        highlighted={highlighted}
        marked={marked}
        onSelect={(e) => {
          setSelected(e.id)
          // a hold across the loop's start: its piece with the throw
          onPick(timeline.events.find((x) => `${x.id}~` === e.id) ?? e)
        }}
        onSeek={onSeek}
        badges={badges}
        onBadge={onEditRule}
        {...(onSetDwell && {
          onRetime: (e: TimelineEvent, dwell: number) => {
            if (e.at === null) return
            const unit = sim.unit ?? 1
            const beat = Math.round(sim.loop.start + e.at)
            onSetDwell(
              {
                hand: e.lane as 0 | 1,
                event: {
                  cycle: compiled.spec.cycle,
                  i: ((beat % compiled.spec.cycle) + compiled.spec.cycle) % compiled.spec.cycle,
                },
              },
              Math.round((dwell / unit) * 100) / 100,
            )
          },
        })}
      />
      {inspected || handPathsOn ? (
        <Group gap="xs" align="flex-start" wrap="wrap">
          {inspected ? (
            <div style={{ flex: '1 1 420px', minWidth: 0 }}>
              <EventInspector
                event={inspected}
                onAddRule={onAddRule}
                previewOf={previewOf}
                tempo={tempo}
                {...(remarks &&
                  onRemarksChange && {
                    remarks: pickedRemarks.map(({ r }) => r.text),
                    onAddRemark: (text: string) =>
                      pickedAt && onRemarksChange([...remarks, { at: pickedAt, text }]),
                    onRemoveRemark: (k: number) =>
                      onRemarksChange(remarks.filter((_, i) => i !== pickedRemarks[k]?.i)),
                  })}
              />
            </div>
          ) : null}
          {handPathsOn ? (
            <div style={{ flex: '0 1 360px', minWidth: 0 }}>
              <HandPathPlot sim={sim} tempo={tempo} beatNow={beatNow} />
            </div>
          ) : null}
        </Group>
      ) : null}
    </Stack>
  )
}
