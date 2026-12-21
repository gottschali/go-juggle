import { Button, Group, Stack, Text } from '@mantine/core'
import { useLocalStorage } from '@mantine/hooks'
import type { Rule, Sim, SimInput } from '@gojuggle/animator-core'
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
import { previewMotion } from '../lib/libraryTiles'
import { EventInspector } from './EventInspector'
import { EventTimeline } from './EventTimeline'
import { HandPathPlot } from './HandPathPlot'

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
 * Later: dragging a hold's catch or throw end to change that event's dwell.
 * The model can't say that yet: the dwell is one `dwellPct` for every event,
 * and a rule moves where a hand catches and throws, not when. It needs a
 * timing op in animator-core's choreography and the sim.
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
