import { Group, ScrollArea, Stack, Text } from '@mantine/core'
import { useEffect, useMemo, useRef, useState } from 'react'
import { isoDate } from '../api/stats'
import type { DayActivity } from '../api/types'
import { formatDuration } from '../lib/duration'
import { activityPalette } from '../colors'
import { ActivityDay } from './ActivityDay'

const CELL = 12
const GAP = 3
const STEP = CELL + GAP
const LEFT = 28 // room for weekday labels
const TOP = 16 // room for month labels

const levelColors = activityPalette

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

function describe(date: Date, day: DayActivity | undefined): string {
  const when = date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })
  if (!day) return `${when}: no practice`
  const parts = []
  if (day.logs > 0) parts.push(`${day.logs} ${day.logs === 1 ? 'log' : 'logs'}`)
  if (day.sessions > 0) parts.push(`${day.sessions} ${day.sessions === 1 ? 'session' : 'sessions'}`)
  if (day.seconds > 0) parts.push(formatDuration(day.seconds))
  return `${when}: ${parts.join(', ')}`
}

/**
 * A GitHub-style calendar of practice: one square per day, a column per
 * week (Monday on top), shaded by how long was practiced. `weeks` columns
 * end with the week holding `end`. Clicking a day opens it below: the
 * time juggled and its logs.
 */
export function ActivityHeatmap({ days, end, weeks = 53 }: { days: DayActivity[]; end: Date; weeks?: number }) {
  const byDate = useMemo(() => new Map(days.map((d) => [d.date, d])), [days])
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
          months.push({ x: LEFT + w * STEP, label: date.toLocaleDateString(undefined, { month: 'short' }) })
        }
        lastMonth = date.getMonth()
      }
      const key = isoDate(date)
      const day = byDate.get(key)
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
          <title>{describe(date, day)}</title>
        </rect>,
      )
    }
  }

  const width = LEFT + weeks * STEP
  const height = TOP + 7 * STEP
  return (
    <Stack gap={4}>
      <ScrollArea type="auto" offsetScrollbars viewportRef={viewport}>
        <svg width={width} height={height} role="img" aria-label="Practice activity calendar" style={{ display: 'block' }}>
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
            <text key={label} x={0} y={TOP + Number(row) * STEP + CELL - 2} fontSize={10} fill="var(--mantine-color-dimmed)">
              {label}
            </text>
          ))}
          {cells}
        </svg>
      </ScrollArea>
      <Group gap={4} justify="flex-end">
        <Text size="xs" c="dimmed">
          Less
        </Text>
        {levelColors.map((color, i) => (
          <svg key={i} width={CELL} height={CELL} aria-hidden>
            <rect width={CELL} height={CELL} rx={2} fill={color} />
          </svg>
        ))}
        <Text size="xs" c="dimmed">
          More
        </Text>
      </Group>
      {selected ? (
        <ActivityDay key={selectedKey} date={selected} day={byDate.get(selectedKey!)} onClose={() => setSelected(null)} />
      ) : null}
    </Stack>
  )
}
