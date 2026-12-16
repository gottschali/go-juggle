import { useRef, type PointerEvent } from 'react'
import type { Replay } from '../lib/practice/useReplay'
import { span } from '../lib/practice/format'
import classes from './VideoPractice.module.css'
import { useTranslation } from 'react-i18next'

type Drag = 'head' | 'start' | 'end'

/**
 * The strip of small pictures along a whole replay, under the stage's
 * picture: the stretch kept is framed in blue with a handle at each end
 * (they snap to whole seconds, where the video can be cut), the rest is
 * dimmed, and a white line is the playhead. Pressing the strip moves the
 * head; dragging a handle moves the start or the end.
 */
export function VideoPracticeTimeline({
  replay,
  duration,
  thumbs,
  count,
  onVideo = true,
}: {
  replay: Pick<Replay, 'range' | 'head' | 'scrub' | 'setRange'>
  /** The whole replay, seconds. */
  duration: number
  /** Image addresses of the strip's pictures, in order; empty while they are made. */
  thumbs: string[]
  /** How many tiles the strip has. */
  count: number
  /** Whether it sits on the picture (full screen) rather than on the page. */
  onVideo?: boolean
}) {
  const { t } = useTranslation()
  const track = useRef<HTMLDivElement>(null)
  const drag = useRef<Drag>(undefined)
  const { range, head } = replay
  const pct = (time: number) => `${(time / (duration || 1)) * 100}%`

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
          aria-label={t('video.clipStart', 'Clip start')}
          aria-valuemin={0}
          aria-valuemax={Math.floor(range[1]) - 1}
          aria-valuenow={range[0]}
          aria-valuetext={t('video.valSeconds', '{{val}} seconds', { val: range[0] })}
          className={classes.handle}
          style={{ left: pct(range[0]) }}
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
          aria-label={t('video.clipEnd', 'Clip end')}
          aria-valuemin={range[0] + 1}
          aria-valuemax={Math.ceil(duration)}
          aria-valuenow={range[1]}
          aria-valuetext={t('video.valSeconds', '{{val}} seconds', { val: range[1] })}
          className={classes.handle}
          style={{ left: pct(range[1]) }}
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
      <div className={onVideo ? classes.trackLabels : classes.trackLabelsPlain}>
        <span>
          {span(duration)} {t('video.beforeStop', 'before Stop')}
        </span>
        <span>{t('shared.stop', 'Stop')}</span>
      </div>
    </div>
  )
}
