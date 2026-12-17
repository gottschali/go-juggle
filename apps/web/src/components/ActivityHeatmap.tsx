import { Group, ScrollArea, Stack, Text } from '@mantine/core'
import { useEffect, useMemo, useRef, useState } from 'react'
import { isoDate } from '../api/stats'
import type { AchievedGoal, DayActivity } from '../api/types'
import { formatDuration } from '../lib/duration'
import { activityAchievementColor, activityPalette, milestoneColor } from '../colors'
import { ActivityDay } from './ActivityDay'
import { useTranslation } from 'react-i18next'
import i18next from 'i18next'

const CELL = 12
const GAP = 3
const STEP = CELL + GAP
const LEFT = 28 // room for weekday labels
const TOP = 16 // room for month labels

const levelColors = activityPalette
/** The radius of the dot on a day a goal was achieved, and of the larger one for a milestone. */
const GOAL_DOT = 2.5
const MILESTONE_DOT = 4.5

/** 0 for no practice; 1-4 by time practiced, a day with logs but no time counting as 1. */
function activityLevel(day: DayActivity | undefined): number {
  if (!day || (day.logs === 0 && day.sessions === 0)) return 0
  const minutes = day.seconds / 60
  if (minutes >= 60) return 4
  if (minutes >= 30) return 3
  if (minutes >= 15) return 2
  return 1
}

/** The Monday on or before d. */
function startOfWeek(d: Date): Date {
  const out = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  out.setDate(out.getDate() - ((out.getDay() + 6) % 7))
  return out
}

// One formatter each, made once: toLocaleDateString builds a new one on
// every call, and the calendar formats a date per day it shows.
const dayFormat = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  year: 'numeric',
})
const monthFormat = new Intl.DateTimeFormat(undefined, { month: 'short' })

function describe(date: Date, day: DayActivity | undefined, achieved: AchievedGoal[]): string {
  const when = dayFormat.format(date)
  const milestones = achieved.filter((a) => a.goal.milestone).length
  const plain = achieved.length - milestones
  const goals =
    (milestones > 0
      ? i18next.t('shared.countMilestonesReached', {
          defaultValue_one: ', {{count}} milestone reached',
          defaultValue_other: ', {{count}} milestones reached',
          count: milestones,
        })
      : '') +
    (plain > 0
      ? i18next.t('shared.countGoalsAchieved', {
          defaultValue_one: ', {{count}} goal achieved',
          defaultValue_other: ', {{count}} goals achieved',
          count: plain,
        })
      : '')
  if (!day)
    return i18next.t('activity.whenNoPracticeGoals', '{{when}}: no practice{{goals}}', {
      when,
      goals,
    })
  const parts = []
  if (day.logs > 0)
    parts.push(
      i18next.t('shared.countLogs', {
        defaultValue_one: '{{count}} log',
        defaultValue_other: '{{count}} logs',
        count: day.logs,
      }),
    )
  if (day.sessions > 0)
    parts.push(
      i18next.t('shared.countSessions', {
        defaultValue_one: '{{count}} session',
        defaultValue_other: '{{count}} sessions',
        count: day.sessions,
      }),
    )
  if (day.seconds > 0) parts.push(formatDuration(day.seconds))
  return `${when}: ${parts.join(', ')}${goals}`
}

/**
 * A GitHub-style calendar of practice: one square per day, a column per
 * week (Monday on top), shaded by how long was practiced. `weeks` columns
 * end with the week holding `end`. A day on which a goal was achieved has
 * a gold dot, one on which a milestone was a larger orange one. Clicking a day opens it below: the time juggled, its logs,
 * and the goals achieved.
 */
export function ActivityHeatmap({
  days,
  achievements = [],
  end,
  weeks = 53,
}: {
  days: DayActivity[]
  achievements?: AchievedGoal[]
  end: Date
  weeks?: number
}) {
  const { t } = useTranslation()
  const byDate = useMemo(() => new Map(days.map((d) => [d.date, d])), [days])
  const achievedByDate = useMemo(() => {
    const map = new Map<string, AchievedGoal[]>()
    for (const a of achievements) map.set(a.date, [...(map.get(a.date) ?? []), a])
    return map
  }, [achievements])
  const [selected, setSelected] = useState<Date | null>(null)
  const selectedKey = selected ? isoDate(selected) : null
  // On a narrow screen, start at the recent end rather than a year ago.
  const viewport = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (viewport.current) viewport.current.scrollLeft = viewport.current.scrollWidth
  }, [weeks])
  const first = useMemo(() => {
    const d = startOfWeek(end)
    d.setDate(d.getDate() - (weeks - 1) * 7)
    return d
  }, [end, weeks])

  const cells = []
  const months: { x: number; label: string }[] = []
  let lastMonth = -1
  for (let w = 0; w < weeks; w++) {
    for (let dow = 0; dow < 7; dow++) {
      const date = new Date(first.getFullYear(), first.getMonth(), first.getDate() + w * 7 + dow)
      if (date > end) break
      if (dow === 0 && date.getMonth() !== lastMonth) {
        // Skip a label squeezed into the first column by a partial month.
        if (w > 0 || date.getDate() <= 7) {
          months.push({
            x: LEFT + w * STEP,
            label: monthFormat.format(date),
          })
        }
        lastMonth = date.getMonth()
      }
      const key = isoDate(date)
      const day = byDate.get(key)
      const achieved = achievedByDate.get(key) ?? []
      cells.push(
        <rect
          key={`${w}-${dow}`}
          x={LEFT + w * STEP}
          y={TOP + dow * STEP}
          width={CELL}
          height={CELL}
          rx={2}
          fill={levelColors[activityLevel(day)]}
          stroke={key === selectedKey ? 'var(--mantine-color-text)' : undefined}
          strokeWidth={key === selectedKey ? 1.5 : undefined}
          style={{ cursor: 'pointer' }}
          onClick={() => setSelected(key === selectedKey ? null : date)}
          data-date={key}
          data-level={activityLevel(day)}
        >
          <title>{describe(date, day, achieved)}</title>
        </rect>,
      )
      if (achieved.length > 0) {
        const milestone = achieved.some((a) => a.goal.milestone)
        cells.push(
          <circle
            key={`${w}-${dow}-goal`}
            cx={LEFT + w * STEP + CELL / 2}
            cy={TOP + dow * STEP + CELL / 2}
            r={milestone ? MILESTONE_DOT : GOAL_DOT}
            fill={milestone ? milestoneColor : activityAchievementColor}
            pointerEvents="none"
            data-achieved={key}
            data-milestone={milestone || undefined}
          />,
        )
      }
    }
  }

  const width = LEFT + weeks * STEP
  const height = TOP + 7 * STEP
  return (
    <Stack gap={4}>
      <ScrollArea type="auto" offsetScrollbars viewportRef={viewport}>
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={t('activity.practiceActivityCalendar', 'Practice activity calendar')}
          style={{ display: 'block' }}
        >
          {months.map((m) => (
            <text key={m.x} x={m.x} y={10} fontSize={10} fill="var(--mantine-color-dimmed)">
              {m.label}
            </text>
          ))}
          {[
            ['Mon', 0],
            ['Wed', 2],
            ['Fri', 4],
          ].map(([label, row]) => (
            <text
              key={label}
              x={0}
              y={TOP + Number(row) * STEP + CELL - 2}
              fontSize={10}
              fill="var(--mantine-color-dimmed)"
            >
              {label}
            </text>
          ))}
          {cells}
        </svg>
      </ScrollArea>
      <Group gap={4} justify="flex-end">
        <Text size="xs" c="dimmed">
          {t('shared.less', 'Less')}
        </Text>
        {levelColors.map((color, i) => (
          <svg key={i} width={CELL} height={CELL} aria-hidden>
            <rect width={CELL} height={CELL} rx={2} fill={color} />
          </svg>
        ))}
        <Text size="xs" c="dimmed">
          {t('shared.more', 'More')}
        </Text>
        {achievements.some((a) => !a.goal.milestone) ? (
          <>
            <svg width={CELL} height={CELL} aria-hidden style={{ marginLeft: 8 }}>
              <rect width={CELL} height={CELL} rx={2} fill={levelColors[0]} />
              <circle cx={CELL / 2} cy={CELL / 2} r={GOAL_DOT} fill={activityAchievementColor} />
            </svg>
            <Text size="xs" c="dimmed">
              {t('activity.goalAchieved', 'Goal achieved')}
            </Text>
          </>
        ) : null}
        {achievements.some((a) => a.goal.milestone) ? (
          <>
            <svg width={CELL} height={CELL} aria-hidden style={{ marginLeft: 8 }}>
              <rect width={CELL} height={CELL} rx={2} fill={levelColors[0]} />
              <circle cx={CELL / 2} cy={CELL / 2} r={MILESTONE_DOT} fill={milestoneColor} />
            </svg>
            <Text size="xs" c="dimmed">
              {t('shared.milestone', 'Milestone')}
            </Text>
          </>
        ) : null}
      </Group>
      {selected ? (
        <ActivityDay
          key={selectedKey}
          date={selected}
          day={byDate.get(selectedKey!)}
          achievements={achievedByDate.get(selectedKey!) ?? []}
          onClose={() => setSelected(null)}
        />
      ) : null}
    </Stack>
  )
}
