import type { RefObject } from 'react'
import { ActionIcon, Button, ColorSwatch, Group, Text } from '@mantine/core'
import { PickColorIcon, RemoveIcon } from '../icons'
import classes from './VideoTrackerPanel.module.css'
import { useTranslation } from 'react-i18next'

/** A part of the picture, as fractions of its width and height from the top left. */
export interface PictureRegion {
  x: number
  y: number
  width: number
  height: number
}

/** A colour as [red, green, blue], 0 to 255. */
export type PickedColor = [number, number, number]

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
 * Lies over the video while a ball is to be picked: a click on a ball says
 * what colour the balls are.
 */
export function BallLayer({
  video,
  onColor,
}: {
  video: RefObject<HTMLVideoElement | null>
  onColor: (color: PickedColor) => void
}) {
  const { t } = useTranslation()
  return (
    <button
      type="button"
      className={classes.clickLayer}
      aria-label={t('video.clickOnABall', 'Click on a ball')}
      onPointerDown={(event) => {
        const picture = video.current?.getBoundingClientRect()
        if (!video.current || !picture) return
        const clamp = (v: number) => Math.min(1, Math.max(0, v))
        const color = colorAt(
          video.current,
          clamp((event.clientX - picture.left) / picture.width),
          clamp((event.clientY - picture.top) / picture.height),
        )
        if (color) onColor(color)
      }}
    />
  )
}

/** The part of the clip to look at, in seconds. */
export interface TimeRange {
  start?: number
  end?: number
}

/**
 * Helping the tracker find the balls, optional: point at a ball to say
 * what colour they are. Without it the tracker finds the colour itself.
 */
export function BallPicker({
  picking,
  onPicking,
  color,
  onClear,
}: {
  picking: boolean
  onPicking: (picking: boolean) => void
  color?: PickedColor
  onClear: () => void
}) {
  const { t } = useTranslation()
  return (
    <Group gap="sm">
      <Button
        variant={picking ? 'filled' : 'default'}
        leftSection={<PickColorIcon />}
        onClick={() => onPicking(!picking)}
        aria-pressed={picking}
      >
        {t('video.pickABall', 'Pick a ball')}
      </Button>
      {color && (
        <Group gap={4}>
          <ColorSwatch
            color={hex(color)}
            size={20}
            aria-label={t('video.theColourPickedForTheBalls', 'The colour picked for the balls')}
          />
          <ActionIcon
            aria-label={t(
              'video.letTheTrackerFindTheBallsColour',
              "Let the tracker find the balls' colour",
            )}
            onClick={onClear}
          >
            <RemoveIcon />
          </ActionIcon>
        </Group>
      )}
      {picking && (
        <Text size="sm" c="dimmed">
          {t(
            'video.pauseTheVideoWhereABallIsClearToSeeAnd',
            'Pause the video where a ball is clear to see, and click on it.',
          )}
        </Text>
      )}
    </Group>
  )
}
