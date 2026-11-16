import { useState, type PointerEvent, type RefObject } from 'react'
import { ActionIcon, Button, ColorSwatch, Group, Text } from '@mantine/core'
import { CropIcon, PickColorIcon, RemoveIcon } from '../icons'
import classes from './VideoTrackerPanel.module.css'

/** A part of the picture, as fractions of its width and height from the top left. */
export interface PictureRegion {
  x: number
  y: number
  width: number
  height: number
}

/** A colour as [red, green, blue], 0 to 255. */
export type PickedColor = [number, number, number]

/** What a click or a drag on the video does while the user helps the tracker. */
export type AssistMode = 'crop' | 'ball'

/** A rectangle smaller than this share of the picture each way was a slip, not a crop. */
const SMALLEST = 0.05
/** How many pixels around the click the ball's colour is averaged over, each way. */
const SAMPLE = 4

/** The colour of the video's picture around a point, from the frame now showing. */
function colorAt(video: HTMLVideoElement, x: number, y: number): PickedColor | undefined {
  const size = 2 * SAMPLE + 1
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return undefined
  ctx.drawImage(
    video,
    x * video.videoWidth - SAMPLE,
    y * video.videoHeight - SAMPLE,
    size,
    size,
    0,
    0,
    size,
    size,
  )
  const { data } = ctx.getImageData(0, 0, size, size)
  const sum = [0, 0, 0]
  for (let i = 0; i < data.length; i += 4) {
    for (let c = 0; c < 3; c++) sum[c] += data[i + c]
  }
  const pixels = data.length / 4
  return [sum[0] / pixels, sum[1] / pixels, sum[2] / pixels]
}

const hex = (color: PickedColor) =>
  `#${color.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`

/**
 * Lies over the video while the user helps the tracker: a drag marks the
 * part of the picture to look at, a click on a ball says what colour the
 * balls are. The part marked stays outlined afterwards. The video's own
 * controls at the bottom stay free.
 */
export function AssistLayer({
  video,
  mode,
  region,
  onRegion,
  onColor,
}: {
  video: RefObject<HTMLVideoElement | null>
  mode?: AssistMode
  region?: PictureRegion
  onRegion: (region: PictureRegion) => void
  onColor: (color: PickedColor) => void
}) {
  const [drag, setDrag] = useState<{ x0: number; y0: number; x1: number; y1: number }>()
  /** Where in the picture a pointer is, as fractions of it. */
  const at = (event: PointerEvent<HTMLButtonElement>) => {
    const picture = video.current?.getBoundingClientRect()
    if (!picture) return undefined
    const clamp = (v: number) => Math.min(1, Math.max(0, v))
    return {
      x: clamp((event.clientX - picture.left) / picture.width),
      y: clamp((event.clientY - picture.top) / picture.height),
    }
  }
  const rectangle = (d: NonNullable<typeof drag>): PictureRegion => ({
    x: Math.min(d.x0, d.x1),
    y: Math.min(d.y0, d.y1),
    width: Math.abs(d.x1 - d.x0),
    height: Math.abs(d.y1 - d.y0),
  })
  const shown = drag ? rectangle(drag) : region
  return (
    <>
      {shown && (
        <span
          className={classes.cropOutline}
          style={{
            left: `${100 * shown.x}%`,
            top: `${100 * shown.y}%`,
            width: `${100 * shown.width}%`,
            height: `${100 * shown.height}%`,
          }}
        />
      )}
      {mode && (
        <button
          type="button"
          className={classes.clickLayer}
          aria-label={
            mode === 'crop' ? 'Drag over the part of the picture to look at' : 'Click on a ball'
          }
          onPointerDown={(event) => {
            const p = at(event)
            if (!p) return
            if (mode === 'ball') {
              const color = video.current && colorAt(video.current, p.x, p.y)
              if (color) onColor(color)
              return
            }
            // The drag goes on when the pointer leaves the picture; where that
            // cannot be had, it ends at the edge.
            try {
              event.currentTarget.setPointerCapture(event.pointerId)
            } catch {
              // No capture for this pointer.
            }
            setDrag({ x0: p.x, y0: p.y, x1: p.x, y1: p.y })
          }}
          onPointerMove={(event) => {
            const p = at(event)
            if (drag && p) setDrag({ ...drag, x1: p.x, y1: p.y })
          }}
          onPointerUp={() => {
            if (!drag) return
            const marked = rectangle(drag)
            setDrag(undefined)
            if (marked.width >= SMALLEST && marked.height >= SMALLEST) onRegion(marked)
          }}
        />
      )}
    </>
  )
}

/**
 * The two ways to help the tracker before an analysis, both optional: mark
 * the part of the picture the juggling happens in, and point at a ball to
 * say what colour the balls are. Without them the tracker finds both itself.
 */
/** The part of the clip to look at, in seconds. */
export interface TimeRange {
  start?: number
  end?: number
}

const seconds = (t: number) => `${t.toFixed(1)} s`

export function AssistControls({
  video,
  range,
  onRange,
  mode,
  onMode,
  region,
  onClearRegion,
  color,
  onClearColor,
}: {
  video: RefObject<HTMLVideoElement | null>
  range?: TimeRange
  onRange: (range?: TimeRange) => void
  mode?: AssistMode
  onMode: (mode?: AssistMode) => void
  region?: PictureRegion
  onClearRegion: () => void
  color?: PickedColor
  onClearColor: () => void
}) {
  const toggle = (wanted: AssistMode) => onMode(mode === wanted ? undefined : wanted)
  return (
    <Group gap="sm" mt="xs">
      <Button
        variant={mode === 'crop' ? 'filled' : 'default'}
        leftSection={<CropIcon />}
        onClick={() => toggle('crop')}
        aria-pressed={mode === 'crop'}
      >
        Crop
      </Button>
      {region && (
        <Group gap={4}>
          <Text size="sm" c="dimmed">
            {Math.round(100 * region.width * region.height)}% of the picture
          </Text>
          <ActionIcon aria-label="Look at the whole picture" onClick={onClearRegion}>
            <RemoveIcon />
          </ActionIcon>
        </Group>
      )}
      <Button
        variant={mode === 'ball' ? 'filled' : 'default'}
        leftSection={<PickColorIcon />}
        onClick={() => toggle('ball')}
        aria-pressed={mode === 'ball'}
      >
        Pick a ball
      </Button>
      {color && (
        <Group gap={4}>
          <ColorSwatch color={hex(color)} size={20} aria-label="The colour picked for the balls" />
          <ActionIcon aria-label="Let the tracker find the balls' colour" onClick={onClearColor}>
            <RemoveIcon />
          </ActionIcon>
        </Group>
      )}
      <Button
        variant="default"
        onClick={() => video.current && onRange({ ...range, start: video.current.currentTime })}
      >
        Start here
      </Button>
      <Button
        variant="default"
        onClick={() => video.current && onRange({ ...range, end: video.current.currentTime })}
      >
        End here
      </Button>
      {range && (
        <Group gap={4}>
          <Text size="sm" c="dimmed">
            {seconds(range.start ?? 0)} to{' '}
            {range.end === undefined ? 'the end' : seconds(range.end)}
          </Text>
          <ActionIcon aria-label="Look at the whole clip" onClick={() => onRange(undefined)}>
            <RemoveIcon />
          </ActionIcon>
        </Group>
      )}
      {mode && (
        <Text size="sm" c="dimmed">
          {mode === 'crop'
            ? 'Drag over the part of the picture the juggling happens in.'
            : 'Pause the video where a ball is clear to see, and click on it.'}
        </Text>
      )}
    </Group>
  )
}
