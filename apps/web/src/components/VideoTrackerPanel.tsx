import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import {
  ActionIcon,
  Alert,
  Anchor,
  Button,
  Chip,
  FileButton,
  Group,
  List,
  Paper,
  Popover,
  Progress,
  ScrollArea,
  SegmentedControl,
  Slider,
  Switch,
  Stack,
  Table,
  Text,
  Title,
  Tooltip,
} from '@mantine/core'
import {
  clipThumbnails,
  exportAnnotated,
  useVideoTracker,
  type ClipCrop,
  type Flight,
  type VideoAnalysis,
} from '@gojuggle/video-tracker-react'
import { DownloadIcon, LayersIcon, PlayIcon, RemoveIcon, UploadIcon, WarningIcon } from '../icons'
import { span, stamp } from '../lib/practice/format'
import { downloadBlob, loadLogo } from '../lib/practice/save'
import { FULL_CROP, type PracticeClip } from '../lib/practice/usePractice'
import {
  dangerColor,
  neutralColor,
  overlayHandInk,
  warningColor,
  warningTextColor,
} from '../colors'
import { propColor } from '../lib/orbitColors'
import {
  DEFAULT_OVERLAY,
  drawTrackOverlay,
  type Layer,
  type OverlayOptions,
} from '../lib/trackOverlay'
import { useCatchLabels } from '../lib/catchLabels'
import { VideoPatternCheck } from './VideoPatternCheck'
import { VideoRhythm } from './VideoRhythm'
import { VideoHeatmap } from './VideoHeatmap'
import { VideoIdealLadder } from './VideoIdealLadder'
import { BallLayer, BallPicker, type PickedColor, type PictureRegion } from './VideoAssist'
import { VideoStage } from './VideoStage'
import practiceClasses from './VideoPractice.module.css'
import { isCropped } from '../lib/practice/crop'
import { useFullscreen } from '../lib/practice/fullscreen'
import { runReplayAction, usePracticeKeys } from '../lib/practice/keys'
import { usePaint } from '../lib/practice/usePaint'
import { useReplay } from '../lib/practice/useReplay'
import { useIsMobile } from '../hooks/useIsMobile'
import { CatchClickLayer, CatchLabelControls } from './VideoCatchLabels'
import { ReferenceList, type Reference } from './ReferenceList'
import classes from './VideoTrackerPanel.module.css'
import poseWasmLoader from '@mediapipe/tasks-vision/vision_wasm_internal.js?url'
import poseWasmBinary from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url'
import { useTranslation, Trans } from 'react-i18next'
import i18next from 'i18next'

// ?hands=gpu or ?hands=cpu says what the pose model computes on, to compare.
const HANDS_ON = new URLSearchParams(window.location.search).get('shared.hands')
const POSE_DELEGATE =
  HANDS_ON === 'gpu' ? ('GPU' as const) : HANDS_ON === 'cpu' ? ('CPU' as const) : undefined

/**
 * The pose model that finds the juggler's hands. Its runtime is bundled
 * with the app, as files only this page asks for; the model itself comes
 * from MediaPipe's own storage on the first analysis and is cached.
 */
const POSE = {
  delegate: POSE_DELEGATE,
  wasmLoader: poseWasmLoader,
  wasmBinary: poseWasmBinary,
  model:
    'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task',
}

const REFERENCES: Reference[] = [
  {
    id: 'cg24',
    get authors() {
      return i18next.t('video.jMCozensSJGodsill', 'J. M. Cozens, S. J. Godsill')
    },
    get title() {
      return i18next.t(
        'video.bimodalMultiobjectLocalisationSiteswap',
        'Bimodal Multi-Object Localisation, Siteswap Inference, and Analysis for Competitive Juggling',
      )
    },
    venue: 'FUSION 2024',
  },
]

/** The analysis widths behind the quality choices, in pixels of the picture. */
const QUALITY_WIDTH = { Faster: 360, Balanced: 540, Precise: 720 }
type Quality = keyof typeof QUALITY_WIDTH

/**
 * Draws what the tracker found over the video as it plays: every ball in
 * the air with its trail, on the parabola fitted to its whole flight, the
 * hands, and the top of each flight, as far as those layers are on.
 */
function TrackOverlay({
  video,
  result,
  layers,
  options,
}: {
  video: RefObject<HTMLVideoElement | null>
  result: VideoAnalysis
  layers: ReadonlySet<Layer>
  options: OverlayOptions
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let frame = 0
    const draw = () => {
      frame = requestAnimationFrame(draw)
      const canvas = canvasRef.current
      const el = video.current
      const ctx = canvas?.getContext('2d')
      if (!canvas || !el || !ctx) return
      const dpr = window.devicePixelRatio || 1
      const w = Math.round(el.clientWidth * dpr)
      const h = Math.round(el.clientHeight * dpr)
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
      }
      ctx.clearRect(0, 0, w, h)
      drawTrackOverlay(ctx, {
        result,
        layers,
        options,
        t: el.currentTime,
        scale: w / result.width,
        dpr,
        ink: getComputedStyle(canvas).color,
      })
    }
    frame = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frame)
  }, [video, result, layers, options])
  return <canvas ref={canvasRef} className={classes.overlay} aria-hidden />
}

const PX_PER_SEC = 140
const ROW = { left: 28, right: 92 }

/**
 * The throws over time, as a ladder: a row per side of the picture and an
 * arc for every flight from where it was thrown to where it was caught,
 * with the throw's value under it.
 */
function FlightLadder({
  video,
  result,
}: {
  video: RefObject<HTMLVideoElement | null>
  result: VideoAnalysis
}) {
  const { t } = useTranslation()
  const cursor = useRef<SVGLineElement>(null)
  const { flights, throws, catches } = result.analysis
  const catchSide = useMemo(
    () => new Map(catches.map((c) => [c.flight, c.hand ?? c.side])),
    [catches],
  )
  useEffect(() => {
    let frame = 0
    const tick = () => {
      frame = requestAnimationFrame(tick)
      const x = String((video.current?.currentTime ?? 0) * PX_PER_SEC)
      cursor.current?.setAttribute('x1', x)
      cursor.current?.setAttribute('x2', x)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [video])
  return (
    <div className={classes.timeline}>
      <svg width={result.duration * PX_PER_SEC + 40} height={120} role="img">
        <title>{t('video.throwsOverTimeByHand', 'Throws over time, by hand')}</title>
        {(['left', 'right'] as const).map((side) => (
          <g key={side}>
            <line
              className={classes.rowLine}
              x1={0}
              x2={result.duration * PX_PER_SEC + 40}
              y1={ROW[side]}
              y2={ROW[side]}
            />
            <text className={classes.rowLabel} x={4} y={ROW[side] - 6}>
              {side}
            </text>
          </g>
        ))}
        {throws.map((thr) => {
          const flight = flights[thr.flight]
          const x1 = thr.t * PX_PER_SEC
          const x2 = flight.tCatch * PX_PER_SEC
          const from = thr.hand ?? thr.side
          const y1 = ROW[from]
          const y2 = ROW[catchSide.get(thr.flight) ?? from]
          // A throw back to the same side bulges away from the other row.
          const bulge = y1 === y2 ? (from === 'left' ? -22 : 22) : 0
          return (
            <g key={thr.flight}>
              <path
                d={`M ${x1} ${y1} Q ${(x1 + x2) / 2} ${(y1 + y2) / 2 + bulge} ${x2} ${y2}`}
                fill="none"
                stroke={propColor(flight.ball)}
                strokeWidth={1.5}
              />
              <text className={classes.value} x={x1} y={from === 'left' ? 14 : 110}>
                {thr.value ?? ''}
              </text>
            </g>
          )
        })}
        <line ref={cursor} className={classes.cursor} y1={0} y2={120} />
      </svg>
    </div>
  )
}

const median = (values: number[]) => [...values].sort((a, b) => a - b)[values.length >> 1]

/**
 * Every throw with its measurements, and how its height compares with the
 * others of its value. A throw's time takes the video to that moment.
 */
function ThrowTable({ result, onSeek }: { result: VideoAnalysis; onSeek: (t: number) => void }) {
  const { t } = useTranslation()
  const { flights, throws } = result.analysis
  const [selected, setSelected] = useState<number>()
  const typical = useMemo(() => {
    const byValue = new Map<number, number[]>()
    for (const thr of throws) {
      if (thr.value === undefined) continue
      byValue.set(thr.value, [...(byValue.get(thr.value) ?? []), flights[thr.flight].heightM])
    }
    return new Map([...byValue].map(([value, heights]) => [value, median(heights)]))
  }, [flights, throws])
  return (
    <ScrollArea h={320}>
      <Table stickyHeader>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>{t('shared.time', 'Time')}</Table.Th>
            <Table.Th>{t('video.hand', 'Hand')}</Table.Th>
            <Table.Th>{t('shared.throw', 'Throw')}</Table.Th>
            <Table.Th>{t('shared.height', 'Height')}</Table.Th>
            <Table.Th>{t('video.vsTypical', 'vs typical')}</Table.Th>
            <Table.Th>{t('shared.dwell', 'Dwell')}</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {throws.map((thr) => {
            const flight: Flight = flights[thr.flight]
            const usual = thr.value === undefined ? undefined : typical.get(thr.value)
            const off = usual ? flight.heightM / usual - 1 : undefined
            return (
              <Table.Tr
                key={thr.flight}
                bg={selected === thr.flight ? 'var(--mantine-primary-color-light)' : undefined}
              >
                <Table.Td>
                  <Button
                    variant="subtle"
                    size="compact-sm"
                    aria-current={selected === thr.flight || undefined}
                    onClick={() => {
                      setSelected(thr.flight)
                      onSeek(thr.t)
                    }}
                  >
                    {thr.t.toFixed(2)} s
                  </Button>
                </Table.Td>
                <Table.Td>{thr.hand ?? thr.side}</Table.Td>
                <Table.Td>{thr.value ?? ''}</Table.Td>
                <Table.Td>
                  {t('video.valCm', '{{val}} cm', { val: Math.round(flight.heightM * 100) })}
                  {flight.dropped ? t('video.dropped', ', dropped') : ''}
                </Table.Td>
                <Table.Td
                  c={off !== undefined && Math.abs(off) >= 0.2 ? warningTextColor : undefined}
                >
                  {off === undefined ? '' : `${off > 0 ? '+' : ''}${Math.round(off * 100)}%`}
                </Table.Td>
                <Table.Td>
                  {thr.dwell === undefined
                    ? ''
                    : t('video.valMs', '{{val}} ms', { val: Math.round(thr.dwell * 1000) })}
                </Table.Td>
              </Table.Tr>
            )
          })}
        </Table.Tbody>
      </Table>
    </ScrollArea>
  )
}

const seconds = (ms: number) => (ms / 1000).toFixed(1)

// ?decoder=seek reads the frames the slow way every browser can, to try
// what a browser without WebCodecs (any page not on https) does.
// ?step=2 looks at every other frame only, to try what that costs in precision.
// ?dump=name sends what the tracker was given for the clip (the ball
// candidates and the hands, not the video) to /__dump/name.json on this
// site, where the benchmark's collector stores it
// (packages/video-tracker-core/bench). The app's own server has no such path.
const DUMP_AS = new URLSearchParams(window.location.search).get('dump')
// ?label=name opens the page ready to mark the clip's catches by hand, and
// saves them to /__dump/name.labels.json, for the benchmark to check the
// tracker's catches against.
const LABEL_AS = new URLSearchParams(window.location.search).get('label')
const FRAME_STEP = Number(new URLSearchParams(window.location.search).get('step')) || 1
const DECODER =
  new URLSearchParams(window.location.search).get('decoder') === 'seek' ? 'seek' : undefined

/**
 * Tracks the balls in a recorded juggling video, in the browser, and shows
 * what it measured: the flights drawn over the video, the throws as a
 * ladder, and each throw's height and timing.
 *
 * `clip` is a stretch of a practice replay handed over to be analysed: it
 * is opened as the video, with its time range and the part of the picture
 * that was cropped.
 */
export default function VideoTrackerPanel({
  active = true,
  clip,
  onBackToReplay,
  onRemoveClip,
}: {
  /** Whether the tab is showing: the keys of the video work only then. */
  active?: boolean
  /** The clip with an address to play it from, which its owner revokes. */
  clip?: PracticeClip & { url: string }
  onBackToReplay?: () => void
  onRemoveClip?: () => void
} = {}) {
  const { t } = useTranslation()
  // ?src= opens a video served by this site straight away, for demos and tests.
  const [url, setUrl] = useState(
    () => clip?.url ?? new URLSearchParams(window.location.search).get('src') ?? undefined,
  )
  const [file, setFile] = useState<File | undefined>(
    () => clip && new File([clip.blob], 'practice.mp4', { type: 'video/mp4' }),
  )
  const [width, setWidth] = useState<Quality>('Balanced')
  const [layers, setLayers] = useState<Layer[]>(['paths', 'hands'])
  const layerSet = useMemo(() => new Set(layers), [layers])
  const [labelling, setLabelling] = useState(LABEL_AS !== null)
  // How the user helps the tracker, if they do: the part to look at, the balls' colour.
  const [crop, setCrop] = useState<ClipCrop>(() => clip?.crop ?? FULL_CROP)
  const [cropEditing, setCropEditing] = useState(false)
  const [picking, setPicking] = useState(false)
  const [ballColor, setBallColor] = useState<PickedColor>()
  const [overlay, setOverlay] = useState(DEFAULT_OVERLAY)
  const [meta, setMeta] = useState<{
    url: string
    duration: number
    width: number
    height: number
  }>()
  const [thumbs, setThumbs] = useState<{ url: string; images: string[] }>()
  const [fullscreenChoice, setFullscreenChoice] = useState(false)
  const phone = useIsMobile()
  const root = useRef<HTMLDivElement>(null)
  const known = meta?.url === url ? meta : undefined
  // The video plays under the same controls as a practice replay: whole, paused, at full speed.
  const player = useReplay(known ? url : undefined, known?.duration ?? 0, Infinity, {
    range: url === clip?.url && clip ? [clip.start, clip.end] : undefined,
    playing: false,
    speed: 1,
    loop: false,
  })
  const video = player.videoRef
  const paint = usePaint(known ? url : undefined)
  const range = useMemo(() => {
    const [start, end] = player.range
    const whole = !known || (start < 0.05 && end > known.duration - 0.05)
    return whole ? undefined : { start, end }
  }, [player.range, known])
  const region = useMemo<PictureRegion | undefined>(
    () => (isCropped(crop) ? { x: crop.x, y: crop.y, width: crop.w, height: crop.h } : undefined),
    [crop],
  )
  // What the clip is called where its catches are kept: as asked, or as its file is.
  const clipName =
    LABEL_AS ?? file?.name.replace(/\.[^.]+$/, '') ?? url?.split('/').pop()?.split('.')[0] ?? 'clip'
  const catchLabels = useCatchLabels(clipName)
  const tracker = useVideoTracker()
  const { reset } = tracker

  // The clip's own address is its owner's to revoke, not this page's.
  useEffect(
    () => () => (url && url !== clip?.url ? URL.revokeObjectURL(url) : undefined),
    [url, clip?.url],
  )

  // The strip of small pictures under the video.
  const thumbCount = phone ? 6 : 12
  useEffect(() => {
    if (!known || !url) return
    let current = true
    void (async () => {
      try {
        const source = file ?? (await (await fetch(url)).blob())
        const images = await clipThumbnails(source, thumbCount)
        if (current) setThumbs({ url, images })
      } catch {
        // The strip is a nicety: without it the tiles stay plain.
      }
    })()
    return () => {
      current = false
    }
  }, [known, url, file, thumbCount])

  const fullscreen = active && !!known && fullscreenChoice
  const leaveFullscreen = useCallback(() => setFullscreenChoice(false), [])
  useFullscreen(root, fullscreen, leaveFullscreen)
  const setEditing = (editing: boolean) => {
    if (editing && !cropEditing && !isCropped(crop)) setCrop({ x: 0.15, y: 0.1, w: 0.7, h: 0.7 })
    setCropEditing(editing)
  }
  usePracticeKeys('stopped', active && !phone && !!known, (action) => {
    if (runReplayAction(action, player)) return
    if (action === 'crop') setEditing(!cropEditing)
    else if (action === 'draw') paint.setOn(!paint.on)
    else if (action === 'fullscreen') setFullscreenChoice((on) => !on)
    else if (action === 'escape') {
      if (cropEditing) setCropEditing(false)
      else if (paint.on) paint.setOn(false)
      else setFullscreenChoice(false)
    }
  })

  const result = tracker.status === 'done' ? tracker.result : undefined
  // In development the last result is within reach of the console, to look
  // into or to save for the offline bench.
  useEffect(() => {
    if (import.meta.env.DEV) Object.assign(window, { videoTrackerResult: result })
  }, [result])
  useEffect(() => {
    if (!result || !DUMP_AS) return
    const { width, height, duration, frames, color, pose, detections } = result
    // Two decimals of a pixel and a tenth of a millisecond are beyond what was measured.
    const body = JSON.stringify(
      { width, height, duration, frames, color, pose, ...detections },
      (_key, value: unknown) => (typeof value === 'number' ? Math.round(value * 1e4) / 1e4 : value),
    )
    void fetch(`/__dump/${encodeURIComponent(DUMP_AS)}.json`, { method: 'POST', body }).then(
      // The collector's driver waits for this.
      (response) => (document.title = response.ok ? 'dumped' : 'dump failed'),
    )
  }, [result])
  // A clip opened to be dumped is analysed at once, with nobody there to press the button.
  const { run } = tracker
  useEffect(() => {
    if (!DUMP_AS || !url || !video.current) return
    run(video.current, { width: QUALITY_WIDTH[width], pose: POSE, file })
    // Only when the clip is first there: the other values are the defaults then.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once per clip
  }, [url, run])
  const analysis = result?.analysis
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState<string>()
  // The analysed stretch with what was found drawn over it and the watermark, as the user sees it.
  const downloadAnnotated = async () => {
    if (!result || !video.current) return
    setExporting(true)
    setExportError(undefined)
    try {
      const source = file ?? (await (await fetch(video.current.currentSrc)).blob())
      const blob = await exportAnnotated(source, {
        start: range?.start ?? 0,
        end: range?.end ?? result.duration,
        logo: await loadLogo(),
        draw: (ctx, t, width) =>
          drawTrackOverlay(ctx, {
            result,
            layers: layerSet,
            options: overlay,
            t,
            scale: width / result.width,
            // The overlay is sized for a screen: a bigger picture draws it bigger.
            dpr: Math.max(1, width / 640),
            ink: overlayHandInk,
          }),
      })
      downloadBlob(blob, `juggling-analysis-${stamp(new Date())}.mp4`)
    } catch (error) {
      setExportError(error instanceof Error ? error.message : String(error))
    } finally {
      setExporting(false)
    }
  }
  return (
    <Stack gap="md">
      <Text maw={860}>
        {t(
          'video.tracksTheBallsInARecordedJugglingVideo',
          'Tracks the balls in a recorded juggling video and measures every throw: its height, its timing and which hand it came from. Works best with a fixed camera and balls that stand out from the background.',
        )}
      </Text>
      {clip && url === clip.url && (
        <Paper p="sm" maw={860}>
          <Group wrap="nowrap" gap="sm">
            <PlayIcon aria-hidden />
            <div style={{ flex: 1, minWidth: 0 }}>
              <Text fw={600}>{t('video.practiceClip', 'Practice clip')}</Text>
              <Text size="xs" c="dimmed">
                {span(Math.round(clip.end - clip.start))}
                {t('video.startSToEndS', ', {{start}} s to {{end}} s', {
                  start: clip.start.toFixed(1),
                  end: clip.end.toFixed(1),
                })}
                {clip.crop ? t('video.cropped', ', cropped') : ''}
              </Text>
            </div>
            {onBackToReplay && (
              <Anchor component="button" type="button" size="sm" onClick={onBackToReplay}>
                {t('video.backToReplay', 'Back to replay')}
              </Anchor>
            )}
            <ActionIcon
              color={neutralColor}
              aria-label={t('video.removeThePracticeClip', 'Remove the practice clip')}
              onClick={() => {
                reset()
                setUrl(undefined)
                setFile(undefined)
                setCrop(FULL_CROP)
                onRemoveClip?.()
              }}
            >
              <RemoveIcon />
            </ActionIcon>
          </Group>
        </Paper>
      )}
      <div>
        <Text fw={500}>{t('video.whatWorksBest', 'What works best')}</Text>
        <List size="sm" c="dimmed">
          <List.Item>
            <Trans i18nKey="video.cameraStandingStillOnATripodOrLeaningOn">
              <b>Camera:</b> standing still, on a tripod or leaning on something, at 60 frames a
              second if it can.
            </Trans>
          </List.Item>
          <List.Item>
            <Trans i18nKey="video.distanceCloseEnoughThatYouFillMostOfThe">
              <b>Distance:</b> close enough that you fill most of the picture, with both hands and
              the top of the highest throw in it.
            </Trans>
          </List.Item>
          <List.Item>
            <Trans i18nKey="video.propsBallsAllOfOneColourThatStandsOut">
              <b>Props:</b> balls, all of one colour that stands out from the background, your skin
              and your clothes. White and grey balls are the hardest to pick out.
            </Trans>
          </List.Item>
          <List.Item>
            <Trans i18nKey="video.backgroundNothingElseThatMovesNoGrassOr">
              <b>Background:</b> nothing else that moves: no grass or leaves in the wind, no people
              walking by.
            </Trans>
          </List.Item>
          <List.Item>
            <Trans i18nKey="video.patternThrowsThatFlyABallHeldOrHanded">
              <b>Pattern:</b> throws that fly. A ball held or handed across (a 2 or a 1) is not
              seen, and a pattern with such beats may read as a simpler one in an uneven rhythm.
            </Trans>
          </List.Item>
        </List>
      </div>
      <Group align="end">
        <FileButton
          accept="video/*"
          onChange={(file) => {
            if (!file) return
            reset()
            // What was marked on the last video says nothing about this one.
            setCrop(FULL_CROP)
            setBallColor(undefined)
            setFile(file)
            setUrl(URL.createObjectURL(file))
          }}
        >
          {(props) => (
            <Button {...props} leftSection={<UploadIcon />} variant="default">
              {url
                ? t('video.chooseAnotherVideo', 'Choose another video')
                : t('video.chooseAVideo', 'Choose a video')}
            </Button>
          )}
        </FileButton>
        <div>
          <SegmentedControl
            aria-label={t('video.analysisQuality', 'Analysis quality')}
            data={Object.keys(QUALITY_WIDTH)}
            value={width}
            onChange={(value) => setWidth(value as Quality)}
          />
          <Text size="xs" c="dimmed">
            {t(
              'video.preciseFindsSmallOrDistantBallsMore',
              'Precise finds small or distant balls more surely and takes longer.',
            )}
          </Text>
        </div>
        <Button
          disabled={!url || tracker.status === 'analysing'}
          onClick={() =>
            video.current &&
            tracker.run(video.current, {
              width: QUALITY_WIDTH[width],
              pose: POSE,
              decoder: DECODER,
              frameStep: FRAME_STEP,
              file,
              region,
              range,
              ballColor,
            })
          }
        >
          {t('video.analyse', 'Analyse')}
        </Button>
      </Group>

      {tracker.status === 'analysing' && (
        <Progress
          value={tracker.progress * 100}
          aria-label={t('video.analysisProgress', 'Analysis progress')}
        />
      )}
      {tracker.status === 'error' && (
        <Alert
          color={dangerColor}
          icon={<WarningIcon />}
          title={t('video.theAnalysisFailed', 'The analysis failed')}
        >
          {tracker.error}
        </Alert>
      )}

      {url && (
        <div>
          <div ref={root} className={fullscreen ? practiceClasses.rootFull : undefined}>
            <div className={fullscreen ? practiceClasses.stageColumn : undefined}>
              <VideoStage
                picture="replay"
                aspect={known ? known.width / known.height : 16 / 9}
                size={known}
                fullscreen={fullscreen}
                phone={phone}
                crop={crop}
                onCrop={setCrop}
                cropEditing={cropEditing}
                onCropEditing={setEditing}
                paint={paint}
                onToggleFullscreen={() => setFullscreenChoice((on) => !on)}
                replay={{
                  player,
                  src: url,
                  duration: known?.duration ?? 0,
                  thumbs: thumbs?.url === url ? thumbs.images : [],
                  trimRow: true,
                  onMetadata: (el) =>
                    setMeta({
                      url,
                      duration: el.duration,
                      width: el.videoWidth,
                      height: el.videoHeight,
                    }),
                }}
              >
                {result && (
                  <TrackOverlay video={video} result={result} layers={layerSet} options={overlay} />
                )}
                {labelling && <CatchClickLayer video={video} labels={catchLabels} />}
                {!labelling && picking && (
                  <BallLayer
                    video={video}
                    onColor={(picked) => {
                      setBallColor(picked)
                      setPicking(false)
                    }}
                  />
                )}
              </VideoStage>
            </div>
          </div>
          {!labelling && (
            <Group mt="xs">
              <BallPicker
                picking={picking}
                onPicking={setPicking}
                color={ballColor}
                onClear={() => setBallColor(undefined)}
              />
            </Group>
          )}
          <Switch
            mt="xs"
            label={t('video.countTheCatchesByHand', 'Count the catches by hand')}
            description={t(
              'video.toCheckWhatTheTrackerFindsAgainstWhatYou',
              'To check what the tracker finds against what you see',
            )}
            checked={labelling}
            onChange={(event) => setLabelling(event.currentTarget.checked)}
          />
          {labelling && (
            <CatchLabelControls
              video={video}
              clip={clipName}
              labels={catchLabels}
              onSpeed={player.setSpeed}
              onSeek={player.seek}
              saveTo={LABEL_AS ? `/__dump/${encodeURIComponent(LABEL_AS)}.labels.json` : undefined}
            />
          )}
        </div>
      )}

      {result && analysis && (
        <>
          {analysis.throws.length === 0 && (
            <Alert
              color={warningColor}
              icon={<WarningIcon size={18} />}
              title={t('video.noJugglingFound', 'No juggling found')}
            >
              {t(
                'video.theTrackerFoundNoBallsInFlightInThis',
                'The tracker found no balls in flight in this video, so there is nothing to measure. Check that the juggler is in the picture, with the balls thrown through the air and the camera standing still. Balls that stand out from the background are found most surely. Marking the part of the picture to look at, or the colour of the balls, can help.',
              )}
            </Alert>
          )}
          <Text>
            {t('video.ballsLengthThrows', '{{balls}} balls, {{length}} throws', {
              balls: analysis.balls,
              length: analysis.throws.length,
            })}
            {analysis.beatSec
              ? t('video.valBeatsASecond', ', {{val}} beats a second', {
                  val: (1 / analysis.beatSec).toFixed(1),
                })
              : ''}
            .{' '}
            <details>
              <summary>{t('video.analysisDetails', 'Analysis details')}</summary>
              <Text size="xs" c="dimmed">
                {t(
                  'video.videoAnalysisDebugSummary',
                  '{{frames}} frames · {{pxPerMetre}} px/m · {{region}} · {{decoder}} · seek {{seek}}s · draw {{draw}}s · read {{read}}s · compare {{compare}}s · hands {{hands}}s · track {{track}}s',
                  {
                    frames: result.frames,
                    pxPerMetre: Math.round(analysis.pxPerMetre),
                    region: result.region
                      ? `${Math.round((100 * result.region.width * result.region.height) / (result.width * result.height))}% of frame`
                      : 'full frame',
                    decoder: result.decoder === 'webcodecs' ? 'WebCodecs' : 'frame stepping',
                    seek: seconds(result.timing.seek),
                    draw: seconds(result.timing.draw),
                    read: seconds(result.timing.read),
                    compare: seconds(result.timing.detect),
                    hands: seconds(result.timing.pose),
                    track: seconds(result.timing.look + result.timing.track),
                  },
                )}
              </Text>
            </details>
          </Text>
          {analysis.throws.length > 0 && (
            <>
              <Group gap="xs">
                <Popover width={300} position="bottom-start">
                  <Tooltip label={t('shared.layersView', 'Layers & view')}>
                    <Popover.Target>
                      <ActionIcon
                        size="lg"
                        variant="default"
                        aria-label={t('video.overlaySettings', 'Overlay settings')}
                      >
                        <LayersIcon size={18} />
                      </ActionIcon>
                    </Popover.Target>
                  </Tooltip>
                  <Popover.Dropdown>
                    <Stack gap="sm">
                      <Title order={5}>{t('shared.layersView', 'Layers & view')}</Title>
                      <Stack gap={6}>
                        <Text size="xs" fw={600} tt="uppercase" c="dimmed">
                          {t('video.drawnOverTheVideo', 'Drawn over the video')}
                        </Text>
                        <Chip.Group
                          multiple
                          value={layers}
                          onChange={(v) => setLayers(v as Layer[])}
                        >
                          <Group gap={6}>
                            <Chip value="paths" size="xs">
                              {t('video.flightPaths', 'Flight paths')}
                            </Chip>
                            {result.pose && (
                              <Chip value="hands" size="xs">
                                {t('shared.hands', 'Hands')}
                              </Chip>
                            )}
                            <Chip value="peaks" size="xs">
                              {t('video.peaks', 'Peaks')}
                            </Chip>
                          </Group>
                        </Chip.Group>
                      </Stack>
                      <div>
                        <Text size="xs" c="dimmed">
                          {t('video.ringRoundABall', 'Ring round a ball')}
                        </Text>
                        <Slider
                          min={3}
                          max={20}
                          value={overlay.radius}
                          onChange={(radius) => setOverlay((o) => ({ ...o, radius }))}
                          label={(v) => t('video.vPx', '{{v}} px', { v })}
                          aria-label={t(
                            'video.radiusOfTheRingRoundABall',
                            'Radius of the ring round a ball',
                          )}
                        />
                      </div>
                      <div>
                        <Text size="xs" c="dimmed">
                          {t('video.trailBehindIt', 'Trail behind it')}
                        </Text>
                        <Slider
                          min={0}
                          max={1}
                          step={0.05}
                          value={overlay.trailSec}
                          onChange={(trailSec) => setOverlay((o) => ({ ...o, trailSec }))}
                          label={(v) => `${v.toFixed(2)} s`}
                          aria-label={t(
                            'video.lengthOfTheTrailBehindABall',
                            'Length of the trail behind a ball',
                          )}
                        />
                      </div>
                    </Stack>
                  </Popover.Dropdown>
                </Popover>
                <Tooltip
                  label={t(
                    'video.saveTheAnalysedPartWithTheOverlayAndThe',
                    'Save the analysed part with the overlay and the Go Juggle mark',
                  )}
                >
                  <Button
                    variant="default"
                    leftSection={<DownloadIcon />}
                    loading={exporting}
                    onClick={() => void downloadAnnotated()}
                  >
                    {t('video.downloadVideo', 'Download video')}
                  </Button>
                </Tooltip>
              </Group>
              {exportError && (
                <Alert
                  color={dangerColor}
                  icon={<WarningIcon />}
                  title={t('video.theVideoCouldNotBeSaved', 'The video could not be saved')}
                >
                  {exportError}
                </Alert>
              )}
              <FlightLadder video={video} result={result} />
              <VideoIdealLadder analysis={analysis} />
              <VideoPatternCheck analysis={analysis} />
              <VideoRhythm analysis={analysis} />
              <VideoHeatmap result={result} />
              <ThrowTable result={result} onSeek={player.seek} />
            </>
          )}
        </>
      )}
      <ReferenceList items={REFERENCES} />
    </Stack>
  )
}
