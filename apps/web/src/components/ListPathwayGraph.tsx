import { Badge, Box, Group, Text, UnstyledButton } from '@mantine/core'
import { useElementSize } from '@mantine/hooks'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import type { ListEntry } from '../api/types'
import { trickLabel } from '../api/tricks'
import { accentColor, achievedColor, neutralColor, themeVar } from '../colors'
import { DoneIcon, ListNoteIcon } from '../icons'
import { layoutPathway, type PathwayEdge, type PathwayStatus } from '../lib/pathway'
import { trickHref } from '../lib/routes'

const NODE_W = 176
const NODE_H = 60
const GAP_X = 24
const GAP_Y = 52
const PAD = 8

const ringColor: Record<PathwayStatus, string> = {
  done: themeVar(achievedColor),
  next: themeVar(accentColor),
  later: themeVar(neutralColor),
}

const statusText: Record<PathwayStatus, string> = {
  done: 'Done',
  next: 'Next up',
  later: 'Later',
}

function nodeLabel(e: ListEntry) {
  if (e.trick) return trickLabel(e.trick)
  const note = e.note ?? ''
  return note.length > 48 ? `${note.slice(0, 48)}...` : note
}

/** A cubic curve from the bottom of one node to the top of the next. */
function curve(x1: number, y1: number, x2: number, y2: number) {
  const k = Math.max(20, (y2 - y1) / 2)
  return `M ${x1} ${y1} C ${x1} ${y1 + k}, ${x2} ${y2 - k}, ${x2} ${y2}`
}

/**
 * A pathway list as a layered graph, top to bottom: each item under the
 * ones it comes after, coloured by where the viewer stands (done, next up,
 * later). Nothing is locked; the colours only say where to look. For its
 * owner, `editable` turns on connection editing: pick an item, then the
 * one that should come after it; click a line to take it away, or a dashed
 * line (a prerequisite the tricks' pages suggest) to add it.
 *
 * The list view beside it is the same information as text, in a valid
 * learning order.
 */
export function ListPathwayGraph({
  entries,
  edges,
  suggestions = [],
  status,
  editable = false,
  onAddEdge,
  onRemoveEdge,
}: {
  entries: ListEntry[]
  edges: PathwayEdge[]
  /** Edges the owner may accept, drawn dashed while editing. */
  suggestions?: PathwayEdge[]
  status: Map<string, PathwayStatus>
  editable?: boolean
  onAddEdge?: (from: string, to: string) => void
  onRemoveEdge?: (from: string, to: string) => void
}) {
  const [picked, setPicked] = useState<string | null>(null)
  // Where the pointer is over the graph, so the connection being made follows it.
  const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null)
  const canvas = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (picked === null) return
    const cancel = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPicked(null)
    }
    window.addEventListener('keydown', cancel)
    return () => window.removeEventListener('keydown', cancel)
  }, [picked])
  const layout = useMemo(() => layoutPathway(entries, edges), [entries, edges])
  const byId = useMemo(() => new Map(entries.map((e) => [e.id, e])), [entries])
  const { ref: container, width: available } = useElementSize()
  // Independent items have no layered relationships to preserve. Wrap their
  // single layer in list order and use the same positions for edit targets.
  const independent = layout.layers.length === 1
  const maxColumns = Math.max(1, Math.floor((available - 2 * PAD + GAP_X) / (NODE_W + GAP_X)))
  const widestLayer = Math.max(1, ...layout.layers.map((l) => l.length))
  const widest = independent ? Math.min(widestLayer, maxColumns) : widestLayer
  const rows = independent ? Math.ceil(entries.length / widest) : layout.layers.length
  const width = widest * NODE_W + (widest - 1) * GAP_X + 2 * PAD
  const rowGap = independent ? GAP_X : GAP_Y
  const height = rows * NODE_H + (rows - 1) * rowGap + 2 * PAD
  const pos = (id: string) => {
    const p = layout.place.get(id)
    if (!p) return { x: 0, y: 0 }
    const offset = independent ? 0 : (widest - layout.layers[p.layer].length) / 2
    return {
      x: PAD + (offset + (p.index % widest)) * (NODE_W + GAP_X),
      y: PAD + (p.layer + Math.floor(p.index / widest)) * (NODE_H + rowGap),
    }
  }
  const label = (id: string) => {
    const e = byId.get(id)
    return e ? nodeLabel(e) : 'an item'
  }
  const drawn = (list: PathwayEdge[]) =>
    list.filter((e) => layout.place.has(e.from) && layout.place.has(e.to))

  const line = (e: PathwayEdge) => {
    const a = pos(e.from)
    const b = pos(e.to)
    return curve(a.x + NODE_W / 2, a.y + NODE_H, b.x + NODE_W / 2, b.y)
  }

  if (entries.length === 0) return null
  return (
    <Box ref={container} miw={0} style={{ overflowX: 'auto' }} data-testid="list-pathway-graph">
      {editable ? (
        <Text size="xs" c="dimmed" mb={4} aria-live="polite">
          {picked
            ? `Choose what comes after ${label(picked)}, or choose it again (or press Escape) to cancel.`
            : 'Choose an item, then the one that comes after it. Click a solid line to take it away.'}
          {suggestions.length > 0 &&
            !picked &&
            ' Dashed lines are prerequisites from the trick pages. Click one to add it.'}
        </Text>
      ) : null}
      <Box
        ref={canvas}
        pos="relative"
        w={width}
        h={height}
        onPointerMove={(e) => {
          if (picked === null || !canvas.current) return
          const box = canvas.current.getBoundingClientRect()
          setPointer({ x: e.clientX - box.left, y: e.clientY - box.top })
        }}
        onPointerLeave={() => setPointer(null)}
      >
        <svg
          width={width}
          height={height}
          style={{ position: 'absolute', inset: 0, color: themeVar(neutralColor) }}
          aria-hidden={!editable}
        >
          <defs>
            <marker
              id="pathway-arrow"
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path d="M 0 0 L 10 5 L 0 10 z" fill="currentColor" />
            </marker>
          </defs>
          {drawn(edges).map((e) => (
            <g key={`${e.from}>${e.to}`}>
              <path
                d={line(e)}
                fill="none"
                stroke="currentColor"
                strokeWidth={1.5}
                markerEnd="url(#pathway-arrow)"
              />
              {editable ? (
                <path
                  d={line(e)}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={14}
                  style={{ cursor: 'pointer' }}
                  role="button"
                  tabIndex={0}
                  aria-label={`Take away: ${label(e.to)} after ${label(e.from)}`}
                  onClick={() => onRemoveEdge?.(e.from, e.to)}
                  onKeyDown={(ev) => {
                    if (ev.key === 'Enter' || ev.key === ' ') {
                      ev.preventDefault()
                      onRemoveEdge?.(e.from, e.to)
                    }
                  }}
                />
              ) : null}
            </g>
          ))}
          {editable && picked !== null && pointer && layout.place.has(picked) ? (
            <path
              d={curve(pos(picked).x + NODE_W / 2, pos(picked).y + NODE_H, pointer.x, pointer.y)}
              fill="none"
              stroke={themeVar(accentColor)}
              strokeWidth={2}
              markerEnd="url(#pathway-arrow)"
              style={{ pointerEvents: 'none' }}
              data-testid="pathway-pending-edge"
            />
          ) : null}
          {editable
            ? drawn(suggestions).map((e) => (
                <g key={`s:${e.from}>${e.to}`}>
                  <path
                    d={line(e)}
                    fill="none"
                    stroke={themeVar(accentColor)}
                    strokeWidth={1.5}
                    strokeDasharray="5 4"
                    markerEnd="url(#pathway-arrow)"
                  />
                  <path
                    d={line(e)}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={14}
                    style={{ cursor: 'pointer' }}
                    role="button"
                    tabIndex={0}
                    aria-label={`Add the suggested connection: ${label(e.to)} after ${label(e.from)}`}
                    onClick={() => onAddEdge?.(e.from, e.to)}
                    onKeyDown={(ev) => {
                      if (ev.key === 'Enter' || ev.key === ' ') {
                        ev.preventDefault()
                        onAddEdge?.(e.from, e.to)
                      }
                    }}
                  />
                </g>
              ))
            : null}
        </svg>
        {entries.map((entry) => {
          const { x, y } = pos(entry.id)
          const state = status.get(entry.id) ?? 'later'
          const selected = picked === entry.id
          const body = (
            <>
              <Group gap={4} wrap="nowrap" align="flex-start">
                {entry.trick ? null : <ListNoteIcon size={14} aria-hidden />}
                <Text size="sm" fw={500} lineClamp={2} style={{ flex: 1 }}>
                  {nodeLabel(entry)}
                </Text>
                {state === 'done' ? (
                  <DoneIcon size={14} color={ringColor.done} role="img" aria-label="Done" />
                ) : null}
              </Group>
              <Group gap={4} wrap="nowrap">
                {entry.trick?.siteswap ? (
                  <Badge variant="outline" size="xs" tt="none">
                    {entry.trick.siteswap}
                  </Badge>
                ) : null}
                {state !== 'done' && (
                  <Text size="xs" c="dimmed">
                    {statusText[state]}
                  </Text>
                )}
              </Group>
            </>
          )
          const style = {
            position: 'absolute' as const,
            left: x,
            top: y,
            width: NODE_W,
            height: NODE_H,
            padding: '4px 8px',
            borderRadius: 'var(--mantine-radius-sm)',
            border: `${state === 'next' || selected ? 2 : 1}px solid ${selected ? themeVar(accentColor) : ringColor[state]}`,
            background: 'var(--mantine-color-body)',
            overflow: 'hidden',
          }
          if (editable) {
            return (
              <UnstyledButton
                key={entry.id}
                style={style}
                aria-pressed={selected}
                onClick={() => {
                  if (picked === null) setPicked(entry.id)
                  else if (picked === entry.id) setPicked(null)
                  else {
                    onAddEdge?.(picked, entry.id)
                    setPicked(null)
                  }
                }}
              >
                {body}
              </UnstyledButton>
            )
          }
          return entry.trick ? (
            <UnstyledButton
              key={entry.id}
              component={Link}
              to={trickHref(entry.trick.id)}
              style={style}
            >
              {body}
            </UnstyledButton>
          ) : (
            <div key={entry.id} style={style}>
              {body}
            </div>
          )
        })}
      </Box>
    </Box>
  )
}
