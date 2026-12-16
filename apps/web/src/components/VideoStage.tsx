import {
  useEffect,
  useRef,
  type CSSProperties,
  type PointerEvent,
  type ReactNode,
  type RefObject,
} from 'react'
import { ActionIcon, Button, Kbd, Text, Tooltip } from '@mantine/core'
import {
  ClearIcon,
  CropIcon,
  ExitFullscreenIcon,
  FrameBackIcon,
  FrameForwardIcon,
  FullscreenIcon,
  LoopIcon,
  MirrorIcon,
  PaintIcon,
  PauseIcon,
  PlayIcon,
  ResetIcon,
  SettingsIcon,
  StopIcon,
} from '../icons'
import { paintColors, recordingColor } from '../colors'
import type { ClipCrop } from '@gojuggle/video-tracker-react'
import { clock, rangeText } from '../lib/practice/format'
import { isCropped, MIN_CROP, shownCrop } from '../lib/practice/crop'
import { drawStrokes, type Paint } from '../lib/practice/usePaint'
import type { Replay } from '../lib/practice/useReplay'
import { VideoPracticeTimeline } from './VideoPracticeTimeline'
import classes from './VideoPractice.module.css'
import { useTranslation } from 'react-i18next'

const pct = (value: number) => `${value * 100}%`
const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value))

type Drag = 'move' | 'topLeft' | 'bottomRight'

/**
 * The box that says which part of the picture to keep, over the whole
 * picture: drag it to move it, drag a corner to resize it (never below a
 * tenth of the picture), everything outside it dimmed.
 */
function CropEditor({
  shown,
  onChange,
  picture,
}: {
  shown: ClipCrop
  onChange: (shown: ClipCrop) => void
  picture: RefObject<HTMLDivElement | null>
}) {
  const start = useRef<{ drag: Drag; x: number; y: number; box: ClipCrop }>(undefined)

  const down = (drag: Drag) => (event: PointerEvent<HTMLElement>) => {
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    start.current = { drag, x: event.clientX, y: event.clientY, box: shown }
  }

  const move = (event: PointerEvent) => {
    const from = start.current
    const size = picture.current?.getBoundingClientRect()
    if (!from || !size) return
    const dx = (event.clientX - from.x) / size.width
    const dy = (event.clientY - from.y) / size.height
    const c = from.box
    if (from.drag === 'move') {
      onChange({ ...c, x: clamp(c.x + dx, 0, 1 - c.w), y: clamp(c.y + dy, 0, 1 - c.h) })
    } else if (from.drag === 'topLeft') {
      const x = clamp(c.x + dx, 0, c.x + c.w - MIN_CROP)
      const y = clamp(c.y + dy, 0, c.y + c.h - MIN_CROP)
      onChange({ x, y, w: c.x + c.w - x, h: c.y + c.h - y })
    } else {
      onChange({
        ...c,
        w: clamp(c.w + dx, MIN_CROP, 1 - c.x),
        h: clamp(c.h + dy, MIN_CROP, 1 - c.y),
      })
    }
  }

  const up = () => (start.current = undefined)

  return (
    <div
      className={classes.cropBox}
      style={{ left: pct(shown.x), top: pct(shown.y), width: pct(shown.w), height: pct(shown.h) }}
      onPointerDown={down('move')}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
    >
      <div
        className={`${classes.corner} ${classes.cornerTopLeft}`}
        onPointerDown={down('topLeft')}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
      />
      <div
        className={`${classes.corner} ${classes.cornerBottomRight}`}
        onPointerDown={down('bottomRight')}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
      />
    </div>
  )
}

/** The drawing, on a canvas of the picture's own pixels, drawn again whenever it changes. */
function PaintCanvas({ paint, width, height }: { paint: Paint; width: number; height: number }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const { strokes } = paint
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (ctx) drawStrokes(ctx, strokes, width, height)
  }, [strokes, width, height])
  return <canvas ref={canvas} width={width} height={height} className={classes.fill} aria-hidden />
}

/** Where a pointer is in the picture's own pixels, whatever the crop, zoom and mirror. */
function pointIn(
  event: { clientX: number; clientY: number },
  feed: HTMLElement | null,
  mirror: boolean,
  size: { width: number; height: number },
): [number, number] {
  const box = feed?.getBoundingClientRect()
  if (!box) return [0, 0]
  const across = Math.max(0, Math.min(1, (event.clientX - box.left) / box.width))
  const down = Math.max(0, Math.min(1, (event.clientY - box.top) / box.height))
  return [(mirror ? 1 - across : across) * size.width, down * size.height]
}

const PEN_NAMES = ['Yellow', 'Red', 'Green', 'White']

/** A round button over the picture, with what it does in a tooltip. */
function StageButton({
  label,
  active,
  onVideo,
  onClick,
  children,
}: {
  label: string
  active?: boolean
  /** On the picture itself (full screen), a button is dark whatever the page is. */
  onVideo?: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <Tooltip label={label} withinPortal={false}>
      <ActionIcon
        size={36}
        variant={active ? 'filled' : 'default'}
        className={active || !onVideo ? undefined : classes.stageButton}
        aria-label={label}
        aria-pressed={active}
        onClick={onClick}
      >
        {children}
      </ActionIcon>
    </Tooltip>
  )
}

export interface StageProps {
  /** What the picture shows: the camera not on yet, the delayed camera, or a video played back. */
  picture: 'idle' | 'live' | 'replay'
  /** Width over height of the picture. */
  aspect: number
  /** The picture's size in pixels, once known: what the drawing is kept in. */
  size?: { width: number; height: number }
  fullscreen: boolean
  phone: boolean
  /** Which part of the picture is kept, in the picture's own sides. */
  crop: ClipCrop
  onCrop: (crop: ClipCrop) => void
  cropEditing: boolean
  onCropEditing: (editing: boolean) => void
  paint: Paint
  /** Whether the picture is shown mirrored; leave out where a mirror makes no sense. */
  mirror?: boolean
  onMirror?: () => void
  onToggleFullscreen: () => void
  /** Opens the settings, where they are not beside the picture (full screen). */
  onSettings?: () => void
  /** The badges of the toolbar. */
  chips?: ReactNode
  /** What the picture says before the camera is on. */
  idle?: ReactNode
  live?: {
    canvasRef: (canvas: HTMLCanvasElement | null) => void
    /** Seconds still to wait for the delay to build up; none once it has. */
    countdown?: number
    /** "10 s delay · 1:24 kept", for full screen. */
    hint: string
    onStop: () => void
  }
  replay?: {
    player: Replay
    src: string
    duration: number
    thumbs: string[]
    /** Shows the range and its Start here and End here with the picture, not only in full screen. */
    trimRow?: boolean
    /** What else the clip row of the controls holds: save, analyse, back to live. */
    clipRow?: ReactNode
    /** Told when the video knows its size and length. */
    onMetadata?: (video: HTMLVideoElement) => void
  }
  /** Laid over the picture, mirrored and cropped with it: what the tracker found, a layer to click on. */
  children?: ReactNode
}

/**
 * The picture of the video app and what goes with it: the delayed camera
 * or a video played back, mirrored, cropped and drawn on as chosen.
 * Beside the picture (a small window) the toolbar sits above it and the
 * timeline and transport below, so nothing covers the video; in full
 * screen they all sit on the picture. The same stage is the practice
 * replay and the analysed video, so both crop, trim, step and draw alike.
 */
export function VideoStage({
  picture: kind,
  aspect,
  size,
  fullscreen,
  phone,
  crop,
  onCrop,
  cropEditing,
  onCropEditing,
  paint,
  mirror = false,
  onMirror,
  onToggleFullscreen,
  onSettings,
  chips,
  idle,
  live,
  replay,
  children,
}: StageProps) {
  const { t } = useTranslation()
  const picture = useRef<HTMLDivElement>(null)
  const feedBox = useRef<HTMLDivElement>(null)
  const shown = shownCrop(crop, mirror)
  const cropped = isCropped(crop)

  // The part of the picture the stage zooms to: all of it while the box is moved.
  const view = cropEditing ? { x: 0, y: 0, w: 1, h: 1 } : shown
  const scale = Math.min(1 / view.w, 1 / view.h)
  const feed: CSSProperties = {
    left: pct(0.5 - (view.x + view.w / 2) * scale),
    top: pct(0.5 - (view.y + view.h / 2) * scale),
    width: pct(scale),
    height: pct(scale),
  }
  const mask: CSSProperties = {
    left: pct(0.5 - (view.w * scale) / 2),
    top: pct(0.5 - (view.h * scale) / 2),
    width: pct(view.w * scale),
    height: pct(view.h * scale),
  }

  const countdown = live?.countdown ?? 0
  const player = replay?.player
  const onVideo = fullscreen
  const drawing = kind === 'replay' && paint.on && !cropEditing

  const toolbar = (
    <>
      <div className={classes.chips}>
        {chips}
        {cropped && (
          <span className={classes.chip}>
            <CropIcon />
            {t('video.croppedScale', 'Cropped {{scale}}×', { scale: scale.toFixed(1) })}
          </span>
        )}
      </div>
      {kind !== 'idle' && (
        <>
          <StageButton
            label={
              cropEditing
                ? t('video.finishCroppingC', 'Finish cropping (C)')
                : t('video.cropC', 'Crop (C)')
            }
            active={cropEditing}
            onVideo={onVideo}
            onClick={() => onCropEditing(!cropEditing)}
          >
            <CropIcon size={18} />
          </StageButton>
          {kind === 'replay' && (
            <StageButton
              label={
                paint.on
                  ? t('video.stopDrawingD', 'Stop drawing (D)')
                  : t('video.drawOnThePictureD', 'Draw on the picture (D)')
              }
              active={paint.on}
              onVideo={onVideo}
              onClick={() => paint.setOn(!paint.on)}
            >
              <PaintIcon size={18} />
            </StageButton>
          )}
          {onMirror && (
            <StageButton
              label={t('video.mirrorM', 'Mirror (M)')}
              active={mirror}
              onVideo={onVideo}
              onClick={onMirror}
            >
              <MirrorIcon size={18} />
            </StageButton>
          )}
          {fullscreen && onSettings && (
            <StageButton
              label={t('common:settings', 'Settings')}
              onVideo={onVideo}
              onClick={onSettings}
            >
              <SettingsIcon size={18} />
            </StageButton>
          )}
          <Tooltip
            label={
              fullscreen
                ? t('video.exitFullScreenF', 'Exit full screen (F)')
                : t('video.fullScreenF', 'Full screen (F)')
            }
            withinPortal={false}
          >
            <Button
              size="compact-md"
              h={36}
              variant="default"
              className={onVideo ? classes.stageButton : undefined}
              leftSection={
                fullscreen ? <ExitFullscreenIcon size={18} /> : <FullscreenIcon size={18} />
              }
              rightSection={
                phone ? undefined : (
                  <Kbd size="xs" aria-hidden>
                    F
                  </Kbd>
                )
              }
              aria-label={
                fullscreen
                  ? t('shared.exitFullScreen', 'Exit full screen')
                  : t('shared.fullScreen', 'Full screen')
              }
              onClick={onToggleFullscreen}
            >
              <span className={classes.fullscreenLabel}>
                {fullscreen
                  ? t('shared.exitFullScreen', 'Exit full screen')
                  : t('shared.fullScreen', 'Full screen')}
              </span>
            </Button>
          </Tooltip>
        </>
      )}
    </>
  )

  const penTools = drawing && (
    <div
      className={fullscreen ? classes.paintTools : classes.paintToolsInline}
      role="group"
      aria-label={t('video.drawingTools', 'Drawing tools')}
    >
      {paintColors.map((color, i) => (
        <ActionIcon
          key={color}
          size={28}
          radius="xl"
          aria-label={t('video.valPen', '{{val}} pen', { val: PEN_NAMES[i] })}
          aria-pressed={paint.color === color}
          className={paint.color === color ? classes.penOn : classes.pen}
          style={{ background: color }}
          onClick={() => paint.setColor(color)}
        />
      ))}
      <StageButton
        label={t('video.undoTheLastLine', 'Undo the last line')}
        onVideo={onVideo}
        onClick={paint.undo}
      >
        <ResetIcon size={16} />
      </StageButton>
      <StageButton
        label={t('video.clearTheDrawing', 'Clear the drawing')}
        onVideo={onVideo}
        onClick={paint.clear}
      >
        <ClearIcon size={16} />
      </StageButton>
    </div>
  )

  const cropBar = cropEditing && (
    <div className={fullscreen ? classes.bottom : classes.cropBarInline}>
      <Text size="xs" className={fullscreen ? classes.hint : classes.hintInline}>
        {t(
          'video.dragTheBoxOrItsCornersAppliesToTheView',
          'Drag the box or its corners. Applies to the view, downloads and analysis.',
        )}
      </Text>
      <Button
        variant="default"
        className={onVideo ? classes.stageButton : undefined}
        onClick={() => onCrop({ x: 0, y: 0, w: 1, h: 1 })}
      >
        {t('shared.reset', 'Reset')}
      </Button>
      <Button onClick={() => onCropEditing(false)}>{t('common:done', 'Done')}</Button>
    </div>
  )

  const trim = fullscreen || replay?.trimRow
  const controls = replay && player && !cropEditing && (
    <div className={fullscreen ? `${classes.bottom} ${classes.replayBar}` : classes.controls}>
      {trim && (
        <div className={classes.clipRow}>
          <Text fw={600} className={onVideo ? classes.onVideo : classes.rangeText}>
            {rangeText(player.range)}
          </Text>
          <Button
            size="compact-md"
            variant="default"
            className={onVideo ? classes.stageButton : undefined}
            onClick={player.startHere}
          >
            {t('video.startHere', 'Start here')}
          </Button>
          <Button
            size="compact-md"
            variant="default"
            className={onVideo ? classes.stageButton : undefined}
            onClick={player.endHere}
          >
            {t('video.endHere', 'End here')}
          </Button>
          <span className={classes.grow} />
          {replay.clipRow}
        </div>
      )}
      <VideoPracticeTimeline
        replay={player}
        duration={replay.duration}
        thumbs={replay.thumbs}
        count={phone ? 6 : 12}
        onVideo={onVideo}
      />
      <div className={classes.transport}>
        <StageButton
          label={t('video.previousFrame', 'Previous frame (←)')}
          onVideo={onVideo}
          onClick={() => player.step(-1 / 30)}
        >
          <FrameBackIcon size={16} />
        </StageButton>
        <Tooltip label={t('video.playOrPauseSpace', 'Play or pause (Space)')} withinPortal={false}>
          <ActionIcon
            size={34}
            w={42}
            variant="filled"
            aria-label={player.playing ? t('shared.pause', 'Pause') : t('shared.play', 'Play')}
            onClick={player.togglePlay}
          >
            {player.playing ? (
              <PauseIcon size={18} weight="fill" />
            ) : (
              <PlayIcon size={18} weight="fill" />
            )}
          </ActionIcon>
        </Tooltip>
        <StageButton
          label={t('video.nextFrame', 'Next frame (→)')}
          onVideo={onVideo}
          onClick={() => player.step(1 / 30)}
        >
          <FrameForwardIcon size={16} />
        </StageButton>
        <span className={onVideo ? classes.time : classes.timePlain}>{clock(player.head)}</span>
        <span className={classes.grow} />
        <div
          role="group"
          aria-label={t('video.replaySpeed', 'Replay speed')}
          className={onVideo ? classes.speed : classes.speedPlain}
        >
          {[0.25, 0.5, 1].map((speed) => (
            <Button
              key={speed}
              size="compact-sm"
              variant={player.speed === speed ? 'filled' : 'subtle'}
              className={player.speed === speed || !onVideo ? undefined : classes.speedOff}
              aria-pressed={player.speed === speed}
              onClick={() => player.setSpeed(speed)}
            >
              {speed === 0.25 ? '¼×' : speed === 0.5 ? '½×' : '1×'}
            </Button>
          ))}
        </div>
        <StageButton
          label={t('video.loop', 'Loop')}
          active={player.loop}
          onVideo={onVideo}
          onClick={() => player.setLoop(!player.loop)}
        >
          <LoopIcon size={16} />
        </StageButton>
      </div>
    </div>
  )

  return (
    <div className={fullscreen ? classes.blockFull : classes.block}>
      {!fullscreen && <div className={classes.toolbar}>{toolbar}</div>}
      {!fullscreen && penTools}
      {!fullscreen && cropBar}
      <div
        className={fullscreen ? `${classes.stage} ${classes.stageFull}` : classes.stage}
        style={{ aspectRatio: fullscreen ? undefined : aspect }}
      >
        {kind === 'idle' ? (
          <div className={classes.idle}>{idle}</div>
        ) : (
          <div ref={picture} className={classes.picture} style={{ ['--aspect' as string]: aspect }}>
            <div ref={feedBox} className={classes.feed} style={feed}>
              <div className={mirror ? `${classes.fill} ${classes.mirrored}` : classes.fill}>
                {kind === 'live' && live && (
                  <canvas ref={live.canvasRef} className={classes.fill} />
                )}
                {kind === 'replay' && replay && (
                  <video
                    ref={replay.player.videoRef}
                    className={classes.fill}
                    src={replay.src}
                    muted
                    playsInline
                    preload="auto"
                    onLoadedMetadata={(event) => replay.onMetadata?.(event.currentTarget)}
                  />
                )}
                {kind === 'replay' && size && (
                  <PaintCanvas paint={paint} width={size.width} height={size.height} />
                )}
                {children}
              </div>
            </div>
            {cropped && !cropEditing && <div className={classes.mask} style={mask} />}
            {drawing && size && (
              <div
                className={classes.paintLayer}
                onPointerDown={(event) => {
                  event.currentTarget.setPointerCapture(event.pointerId)
                  paint.begin(pointIn(event, feedBox.current, mirror, size))
                }}
                onPointerMove={(event) => {
                  if (event.buttons) paint.extend(pointIn(event, feedBox.current, mirror, size))
                }}
              />
            )}
            {cropEditing && (
              <CropEditor
                shown={shown}
                picture={picture}
                onChange={(next) => onCrop(shownCrop(next, mirror))}
              />
            )}
            {kind === 'replay' && !cropEditing && (
              <div
                className={classes.watermark}
                style={{ bottom: fullscreen ? (phone ? 196 : 170) : 12 }}
                aria-hidden
              >
                <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width={14} height={14} />
                {t('shared.goJuggle', 'Go Juggle')}
              </div>
            )}
          </div>
        )}

        {fullscreen && kind !== 'idle' && <div className={classes.top}>{toolbar}</div>}
        {fullscreen && penTools}

        {countdown > 0 && (
          <div className={classes.countdown}>
            <span className={classes.count}>{Math.max(1, Math.ceil(countdown))}</span>
            <Text>
              {t('video.buildingUpTheDelayStartJuggling', 'Building up the delay. Start juggling.')}
            </Text>
          </div>
        )}

        {fullscreen && cropBar}

        {fullscreen && kind === 'live' && live && !cropEditing && (
          <div className={`${classes.bottom} ${classes.bottomCentre}`}>
            <Text size="sm" className={classes.onVideo}>
              {live.hint}
            </Text>
            <StopButton onClick={live.onStop} h={76} w={phone ? '100%' : 360} />
          </div>
        )}

        {fullscreen && controls}
      </div>
      {!fullscreen && controls}
    </div>
  )
}

/** The big red Stop, what a phone propped up across the room is aimed at. */
export function StopButton({
  onClick,
  h,
  w,
  fz = 24,
  hint,
}: {
  onClick: () => void
  h: number
  w?: number | string
  fz?: number
  /** A key shown on the button, for a desktop. */
  hint?: string
}) {
  const { t } = useTranslation()
  return (
    <Button
      color={recordingColor}
      h={h}
      w={w}
      fz={fz}
      fw={700}
      radius="md"
      leftSection={<StopIcon size={fz + 4} weight="fill" />}
      rightSection={
        hint ? (
          <Kbd size="xs" aria-hidden>
            {hint}
          </Kbd>
        ) : undefined
      }
      onClick={onClick}
    >
      {t('shared.stop', 'Stop')}
    </Button>
  )
}
