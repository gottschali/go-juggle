import { useRef, type CSSProperties, type PointerEvent } from 'react'
import type { JugglingRun } from '@gojuggle/video-tracker-react'
import type { Replay } from '../lib/practice/useReplay'
import { clock, span } from '../lib/practice/format'
import { isRunRange, runRange } from '../lib/practice/runs'
import classes from './VideoPractice.module.css'
import { useTranslation } from 'react-i18next'

type Drag = 'head' | 'start' | 'end'

/**
 * The strip of small pictures along a whole replay, under the stage's
 * picture: the stretch kept is framed in blue with a handle at each end
 * (they snap to whole seconds, where the video can be cut), the rest is
 * dimmed, and a white line is the playhead. Pressing the strip moves the
 * head; dragging a handle moves the start or the end. The runs of juggling
 * found in it, when they are, are marked under the strip: pressing one
 * makes it the range.
 */
export function VideoPracticeTimeline({
  replay,
  duration,
  thumbs,
  count,
  runs,
  onVideo = true,
}: {
  replay: Pick<Replay, 'range' | 'head' | 'scrub' | 'setRange' | 'select'>
  /** The whole replay, seconds. */
  duration: number
  /** Image addresses of the strip's pictures, in order; empty while they are made. */
  thumbs: string[]
  /** How many tiles the strip has. */
  count: number
  /** The runs of juggling found in the replay. */
  runs?: JugglingRun[]
  /** Whether it sits on the picture (full screen) rather than on the page. */
  onVideo?: boolean
}) {
  const { t } = useTranslation()
  const track = useRef<HTMLDivElement>(null)
  const drag = useRef<Drag>(undefined)
  const { range, head } = replay
  const pct = (time: number) => `${(time / (duration || 1)) * 100}%`
  const cqw = (time: number) => `${(time / (duration || 1)) * 100}cqw`

  const timeAt = (event: PointerEvent) => {
    const box = track.current?.getBoundingClientRect()
    if (!box) return 0
    return Math.max(0, Math.min(1, (event.clientX - box.left) / box.width)) * duration
  }

  const move = (event: PointerEvent) => {
    const kind = drag.current
    if (!kind) return
    const time = timeAt(event)
    if (kind === 'head') replay.scrub(time)
    else if (kind === 'start') {
      const start = Math.max(0, Math.min(Math.round(time), Math.floor(range[1]) - 1))
      replay.setRange([start, range[1]])
      replay.scrub(start)
    } else {
      const end = Math.min(Math.ceil(duration), Math.max(Math.round(time), range[0] + 1))
      replay.setRange([range[0], end])
    }
  }

  const grab = (kind: Drag) => (event: PointerEvent<HTMLElement>) => {
    event.stopPropagation()
    drag.current = kind
    // Captured by the strip, so a drag that leaves it carries on.
    track.current?.setPointerCapture(event.pointerId)
    if (kind === 'head') replay.scrub(timeAt(event))
  }

  return (
    <div>
      <div
        ref={track}
        className={classes.track}
        style={{ '--from': cqw(range[0]), '--to': cqw(range[1]) } as CSSProperties}
        onPointerDown={grab('head')}
        onPointerMove={move}
        onPointerUp={() => (drag.current = undefined)}
        onPointerCancel={() => (drag.current = undefined)}
      >
        {Array.from({ length: count }, (_, i) => (
          <div
            key={i}
            className={classes.tile}
            style={thumbs[i] ? { backgroundImage: `url(${thumbs[i]})` } : undefined}
          />
        ))}
        <div className={classes.dim} style={{ left: 0, width: pct(range[0]) }} />
        <div className={classes.dim} style={{ right: 0, width: pct(duration - range[1]) }} />
        <div
          className={classes.frame}
          style={{ left: pct(range[0]), width: pct(range[1] - range[0]) }}
        />
        <div
          role="slider"
          tabIndex={0}
          aria-label={t('video.timeline.clipStart')}
          aria-valuemin={0}
          aria-valuemax={Math.floor(range[1]) - 1}
          aria-valuenow={range[0]}
          aria-valuetext={t('video.timeline.valSeconds', { val: range[0] })}
          className={`${classes.handle} ${classes.handleStart}`}
          onPointerDown={grab('start')}
          onKeyDown={(event) => {
            if (event.key === 'ArrowLeft') replay.setRange([Math.max(0, range[0] - 1), range[1]])
            if (event.key === 'ArrowRight')
              replay.setRange([Math.min(range[0] + 1, Math.floor(range[1]) - 1), range[1]])
          }}
        >
          <span className={classes.grip} />
        </div>
        <div
          role="slider"
          tabIndex={0}
          aria-label={t('video.timeline.clipEnd')}
          aria-valuemin={range[0] + 1}
          aria-valuemax={Math.ceil(duration)}
          aria-valuenow={range[1]}
          aria-valuetext={t('video.timeline.valSeconds', { val: range[1] })}
          className={`${classes.handle} ${classes.handleEnd}`}
          onPointerDown={grab('end')}
          onKeyDown={(event) => {
            if (event.key === 'ArrowLeft')
              replay.setRange([range[0], Math.max(range[0] + 1, range[1] - 1)])
            if (event.key === 'ArrowRight')
              replay.setRange([range[0], Math.min(Math.ceil(duration), range[1] + 1)])
          }}
        >
          <span className={classes.grip} />
        </div>
        <div className={classes.playhead} style={{ left: pct(head) }} />
      </div>
      {runs && runs.length > 0 && (
        <div className={onVideo ? `${classes.runLane} ${classes.runLaneOnVideo}` : classes.runLane}>
          {runs.map((run, i) => {
            const [start, end] = runRange(run, duration)
            const picked = isRunRange(run, duration, range)
            const label = t('video.runs.run', {
              index: i + 1,
              start: clock(run.start),
              length: span(run.end - run.start),
            })
            return (
              <button
                key={run.start}
                type="button"
                aria-label={label}
                aria-pressed={picked}
                title={label}
                className={picked ? `${classes.run} ${classes.runPicked}` : classes.run}
                style={{ left: pct(run.start), width: pct(run.end - run.start) }}
                onClick={() => replay.select([start, end])}
              />
            )
          })}
        </div>
      )}
      <div className={onVideo ? classes.trackLabels : classes.trackLabelsPlain}>
        <span>{t('video.timeline.beforeStop', { span: span(duration) })}</span>
        <span>{t('common.stop')}</span>
      </div>
    </div>
  )
}
