import { useEffect, useState, type MouseEvent, type RefObject } from 'react'
import { Button, Group, SegmentedControl, Stack, Text } from '@mantine/core'
import { DeleteIcon, SaveIcon, UndoIcon } from '../icons'
import type { useCatchLabels } from '../lib/catchLabels'
import classes from './VideoTrackerPanel.module.css'

const SPEEDS = ['0.25', '0.5', '1']
/** A frame of a 60 frames a second clip, for stepping with the arrow keys, seconds. */
const STEP_SEC = 1 / 60
/** How long around a catch its mark is shown in the picture, seconds. */
const SHOWN_SEC = 0.4

type Labels = ReturnType<typeof useCatchLabels>

/**
 * Lies over the video while catches are marked: a click says a ball was
 * caught there, now. It leaves the video's own controls at the bottom free.
 */
export function CatchClickLayer({
  video,
  labels,
}: {
  video: RefObject<HTMLVideoElement | null>
  labels: Labels
}) {
  const [now, setNow] = useState(0)
  useEffect(() => {
    const element = video.current
    if (!element) return
    const tick = () => setNow(element.currentTime)
    element.addEventListener('timeupdate', tick)
    element.addEventListener('seeked', tick)
    return () => {
      element.removeEventListener('timeupdate', tick)
      element.removeEventListener('seeked', tick)
    }
  }, [video])
  const mark = (event: MouseEvent<HTMLButtonElement>) => {
    const picture = video.current?.getBoundingClientRect()
    if (!video.current || !picture) return
    labels.add({
      t: video.current.currentTime,
      x: (event.clientX - picture.left) / picture.width,
      y: (event.clientY - picture.top) / picture.height,
    })
  }
  return (
    <>
      <button
        type="button"
        className={classes.clickLayer}
        aria-label="Mark a catch where you click"
        onClick={mark}
      />
      {labels.labels
        .filter((label) => label.x !== undefined && Math.abs(label.t - now) <= SHOWN_SEC)
        .map((label) => (
          <span
            key={`${label.t}-${label.x}`}
            className={classes.catchMark}
            style={{ left: `${100 * label.x!}%`, top: `${100 * label.y!}%` }}
          />
        ))}
    </>
  )
}

/**
 * The controls for marking a clip's catches by hand: how fast it plays, how
 * many are marked, taking one back, and saving them. C marks a catch at the
 * moment showing, Z takes the last back, space plays and pauses, the arrow
 * keys step a frame.
 */
export function CatchLabelControls({
  video,
  clip,
  labels,
  saveTo,
  onSpeed,
}: {
  video: RefObject<HTMLVideoElement | null>
  /** What the clip is called in the saved file. */
  clip: string
  labels: Labels
  /** Where on this site the labels are sent; without it they are downloaded as a file. */
  saveTo?: string
  /** Sets how fast the video plays, 1 being as recorded. */
  onSpeed: (rate: number) => void
}) {
  const [speed, setSpeed] = useState('1')
  const [saved, setSaved] = useState<string>()
  const { add, undo } = labels

  const play = (value: string) => {
    setSpeed(value)
    onSpeed(Number(value))
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const element = video.current
      const typing = event.target instanceof HTMLInputElement
      if (!element || typing || event.metaKey || event.ctrlKey || event.altKey) return
      const key = event.key.toLowerCase()
      if (key === 'c') add({ t: element.currentTime })
      else if (key === 'z') undo()
      else if (key === ' ') void (element.paused ? element.play() : element.pause())
      else if (key === 'arrowright') element.currentTime += STEP_SEC
      else if (key === 'arrowleft') element.currentTime -= STEP_SEC
      else return
      event.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [video, add, undo])

  const save = async () => {
    const body = JSON.stringify(
      { clip, duration: video.current?.duration, catches: labels.labels },
      (_key, value: unknown) => (typeof value === 'number' ? Math.round(value * 1e4) / 1e4 : value),
    )
    if (saveTo) {
      const response = await fetch(saveTo, { method: 'POST', body }).catch(() => undefined)
      setSaved(response?.ok ? `Saved ${labels.labels.length} catches.` : 'Saving failed.')
      return
    }
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([body], { type: 'application/json' }))
    link.download = `${clip}.labels.json`
    link.click()
    URL.revokeObjectURL(link.href)
    setSaved(`Downloaded ${labels.labels.length} catches.`)
  }

  return (
    <Stack gap="xs">
      <Text size="sm">
        <b>{labels.labels.length} catches marked.</b>{' '}
        <Text span c="dimmed">
          Press C at each catch, or click the ball in the picture. Z takes the last one back, space
          plays and pauses, the arrow keys step a frame.
        </Text>
      </Text>
      <Group>
        <SegmentedControl
          aria-label="Playback speed"
          data={SPEEDS.map((value) => ({ value, label: `${value}×` }))}
          value={speed}
          onChange={play}
        />
        <Button
          variant="default"
          leftSection={<UndoIcon />}
          onClick={labels.undo}
          disabled={labels.labels.length === 0}
        >
          Take back
        </Button>
        <Button
          variant="default"
          leftSection={<DeleteIcon />}
          onClick={labels.clear}
          disabled={labels.labels.length === 0}
        >
          Clear
        </Button>
        <Button
          leftSection={<SaveIcon />}
          onClick={() => void save()}
          disabled={labels.labels.length === 0}
        >
          Save
        </Button>
        {saved && (
          <Text size="sm" c="dimmed">
            {saved}
          </Text>
        )}
      </Group>
    </Stack>
  )
}
