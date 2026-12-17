import { useEffect, useRef, useState, type MouseEvent, type RefObject } from 'react'
import { Button, Group, SegmentedControl, Stack, Text } from '@mantine/core'
import { DeleteIcon, SaveIcon, UndoIcon } from '../icons'
import type { CatchLabel, useCatchLabels } from '../lib/catchLabels'
import classes from './VideoTrackerPanel.module.css'
import { useTranslation } from 'react-i18next'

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
  const { t } = useTranslation()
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
        aria-label={t('video.markACatchWhereYouClick', 'Mark a catch where you click')}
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

/** How wide a second of the clip is on the timeline of marks, pixels. */
const PX_PER_SEC = 60
/** A mark this much nearer to the one before than is usual is probably one catch marked twice. */
const TOO_CLOSE = 0.45
/** And a gap this much longer than is usual probably has a catch missing in it. */
const TOO_FAR = 1.8

/**
 * The marked catches laid out along the clip, as a rhythm to look at: two
 * marks too close together or a gap where one is missing show at a glance,
 * which a count does not. A mark takes the video to its moment, and can then
 * be taken out.
 */
function CatchTimeline({
  video,
  labels,
  onSeek,
}: {
  video: RefObject<HTMLVideoElement | null>
  labels: Labels
  onSeek: (t: number) => void
}) {
  const { t } = useTranslation()
  const strip = useRef<HTMLDivElement>(null)
  const cursor = useRef<HTMLSpanElement>(null)
  const [duration, setDuration] = useState(0)
  const [selected, setSelected] = useState<CatchLabel>()
  const marks = labels.labels

  useEffect(() => {
    const element = video.current
    if (!element) return
    const measure = () => setDuration(Number.isFinite(element.duration) ? element.duration : 0)
    measure()
    element.addEventListener('durationchange', measure)
    return () => element.removeEventListener('durationchange', measure)
  }, [video])

  // The line at the moment showing, kept in view as the clip plays.
  useEffect(() => {
    let frame = 0
    const tick = () => {
      frame = requestAnimationFrame(tick)
      const x = (video.current?.currentTime ?? 0) * PX_PER_SEC
      if (cursor.current) cursor.current.style.left = `${x}px`
      const view = strip.current
      if (view && (x < view.scrollLeft || x > view.scrollLeft + view.clientWidth - 40)) {
        view.scrollLeft = Math.max(0, x - 80)
      }
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [video])

  const gaps = marks.slice(1).map((label, k) => label.t - marks[k].t)
  const usual = [...gaps].sort((a, b) => a - b)[gaps.length >> 1] ?? 0
  const close = gaps.filter((gap) => gap < TOO_CLOSE * usual).length
  const far = gaps.filter((gap) => gap > TOO_FAR * usual).length
  const chosen = selected && marks.includes(selected) ? selected : undefined

  return (
    <Stack gap={4}>
      <div ref={strip} className={classes.catchTimeline}>
        <div className={classes.catchStrip} style={{ width: duration * PX_PER_SEC + 40 }}>
          {Array.from({ length: Math.floor(duration) + 1 }, (_, second) => (
            <span
              key={second}
              className={classes.catchSecond}
              style={{ left: second * PX_PER_SEC }}
            >
              {second}
            </span>
          ))}
          {gaps.map((gap, k) =>
            gap > TOO_FAR * usual ? (
              <span
                key={`gap-${marks[k].t}`}
                className={classes.catchGap}
                style={{ left: marks[k].t * PX_PER_SEC, width: gap * PX_PER_SEC }}
              />
            ) : null,
          )}
          {marks.map((label, k) => (
            <button
              key={`${label.t}-${label.x ?? ''}-${k}`}
              type="button"
              className={classes.catchTick}
              data-odd={k > 0 && gaps[k - 1] < TOO_CLOSE * usual ? true : undefined}
              data-selected={label === chosen || undefined}
              style={{ left: label.t * PX_PER_SEC }}
              aria-label={t('video.catchAtTSeconds', 'Catch at {{t}} seconds', {
                t: label.t.toFixed(2),
              })}
              aria-pressed={label === chosen}
              onClick={() => {
                setSelected(label)
                onSeek(label.t)
              }}
            />
          ))}
          <span ref={cursor} className={classes.catchCursor} />
        </div>
      </div>
      <Group gap="sm">
        <Text size="sm" c="dimmed">
          {close === 0 && far === 0
            ? t('video.theMarksAreEvenlySpaced', 'The marks are evenly spaced.')
            : t('shared.closeVeryCloseToTheOneBeforeCountLong', {
                defaultValue_one:
                  '{{close}} very close to the one before, {{count}} long gap: click a mark to go there.',
                defaultValue_other:
                  '{{close}} very close to the one before, {{count}} long gaps: click a mark to go there.',
                count: far,
                close,
              })}
        </Text>
        {chosen && (
          <Button
            size="compact-sm"
            variant="default"
            leftSection={<DeleteIcon />}
            onClick={() => {
              labels.remove(chosen)
              setSelected(undefined)
            }}
          >
            {t('video.removeTheMarkAtTS', 'Remove the mark at {{t}} s', { t: chosen.t.toFixed(2) })}
          </Button>
        )}
      </Group>
    </Stack>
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
  onSeek,
}: {
  video: RefObject<HTMLVideoElement | null>
  /** What the clip is called in the saved file. */
  clip: string
  labels: Labels
  /** Where on this site the labels are sent; without it they are downloaded as a file. */
  saveTo?: string
  /** Sets how fast the video plays, 1 being as recorded. */
  onSpeed: (rate: number) => void
  /** Takes the video to a moment, seconds, and pauses it there. */
  onSeek: (t: number) => void
}) {
  const { t } = useTranslation()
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
      setSaved(
        response?.ok
          ? t('video.savedLengthCatches', 'Saved {{length}} catches.', {
              length: labels.labels.length,
            })
          : t('video.savingFailed', 'Saving failed.'),
      )
      return
    }
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([body], { type: 'application/json' }))
    link.download = `${clip}.labels.json`
    link.click()
    URL.revokeObjectURL(link.href)
    setSaved(
      t('video.downloadedLengthCatches', 'Downloaded {{length}} catches.', {
        length: labels.labels.length,
      }),
    )
  }

  return (
    <Stack gap="xs">
      <Text size="sm">
        <b>
          {t('video.lengthCatchesMarked', '{{length}} catches marked.', {
            length: labels.labels.length,
          })}
        </b>{' '}
        <Text span c="dimmed">
          {t(
            'video.pressCAtEachCatchOrClickTheBallInThe',
            'Press C at each catch, or click the ball in the picture. Z takes the last one back, space plays and pauses, the arrow keys step a frame.',
          )}
        </Text>
      </Text>
      <CatchTimeline video={video} labels={labels} onSeek={onSeek} />
      <Group>
        <SegmentedControl
          aria-label={t('shared.playbackSpeed', 'Playback speed')}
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
          {t('video.takeBack', 'Take back')}
        </Button>
        <Button
          variant="default"
          leftSection={<DeleteIcon />}
          onClick={labels.clear}
          disabled={labels.labels.length === 0}
        >
          {t('common:clear', 'Clear')}
        </Button>
        <Button
          leftSection={<SaveIcon />}
          onClick={() => void save()}
          disabled={labels.labels.length === 0}
        >
          {t('common:save', 'Save')}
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
