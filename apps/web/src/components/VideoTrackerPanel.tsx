import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import {
  Alert,
  Button,
  Chip,
  FileButton,
  Group,
  List,
  Progress,
  ScrollArea,
  SegmentedControl,
  Slider,
  Switch,
  Stack,
  Table,
  Text,
} from '@mantine/core'
import {
  flightAt,
  useVideoTracker,
  type Flight,
  type VideoAnalysis,
} from '@gojuggle/video-tracker-react'
import { UploadIcon, WarningIcon } from '../icons'
import { dangerColor, warningTextColor } from '../colors'
import { propColor, propColorResolved } from '../lib/orbitColors'
import { useCatchLabels } from '../lib/catchLabels'
import { VideoPatternCheck } from './VideoPatternCheck'
import { VideoRhythm } from './VideoRhythm'
import { VideoHeatmap } from './VideoHeatmap'
import { VideoIdealLadder } from './VideoIdealLadder'
import {
  AssistControls,
  AssistLayer,
  type AssistMode,
  type PickedColor,
  type PictureRegion,
  type TimeRange,
} from './VideoAssist'
import { CatchClickLayer, CatchLabelControls } from './VideoCatchLabels'
import { ReferenceList, type Reference } from './ReferenceList'
import classes from './VideoTrackerPanel.module.css'
import poseWasmLoader from '@mediapipe/tasks-vision/vision_wasm_internal.js?url'
import poseWasmBinary from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url'

// ?hands=gpu or ?hands=cpu says what the pose model computes on, to compare.
const HANDS_ON = new URLSearchParams(window.location.search).get('hands')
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
    authors: 'J. M. Cozens, S. J. Godsill',
    title:
      'Bimodal Multi-Object Localisation, Siteswap Inference, and Analysis for Competitive Juggling',
    venue: 'FUSION 2024',
  },
]

/** The analysis widths behind the quality choices, in pixels of the picture. */
const QUALITY_WIDTH = { Faster: 360, Balanced: 540, Precise: 720 }
type Quality = keyof typeof QUALITY_WIDTH

type Layer = 'paths' | 'hands' | 'peaks'

const faviconUrl = `${import.meta.env.BASE_URL}favicon.svg`

/** How the overlay draws a ball: the ring round it and the trail behind it. */
interface OverlayOptions {
  /** Radius of the ring round a ball, in pixels of the screen. */
  radius: number
  /** How long a ball's trail is drawn behind it, seconds. */
  trailSec: number
}

const DEFAULT_OVERLAY: OverlayOptions = { radius: 7, trailSec: 0.25 }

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
      const scale = w / result.width
      const t = el.currentTime
      ctx.clearRect(0, 0, w, h)
      ctx.lineCap = 'round'
      const valueOf = new Map(result.analysis.throws.map((thr) => [thr.flight, thr.value]))
      for (const [index, flight] of result.analysis.flights.entries()) {
        if (t < flight.tThrow || t > flight.tCatch) continue
        const color = propColorResolved(flight.ball)
        if (layers.has('peaks')) {
          const { x, y } = flight.apex
          ctx.fillStyle = color
          ctx.beginPath()
          ctx.arc(x * scale, y * scale, 4 * dpr, 0, 2 * Math.PI)
          ctx.fill()
          const value = valueOf.get(index)
          if (value !== undefined) {
            ctx.font = `${12 * dpr}px sans-serif`
            ctx.fillText(String(value), x * scale + 7 * dpr, y * scale - 5 * dpr)
          }
        }
        if (!layers.has('paths')) continue
        const path = (from: number, to: number) => {
          ctx.beginPath()
          const steps = 24
          for (let k = 0; k <= steps; k++) {
            const p = flightAt(flight, from + ((to - from) * k) / steps)
            if (k === 0) ctx.moveTo(p.x * scale, p.y * scale)
            else ctx.lineTo(p.x * scale, p.y * scale)
          }
          ctx.stroke()
        }
        ctx.strokeStyle = color
        ctx.globalAlpha = 0.35
        ctx.lineWidth = 1.5 * dpr
        path(flight.tThrow, flight.tCatch)
        ctx.globalAlpha = 1
        ctx.lineWidth = 3 * dpr
        path(Math.max(flight.tThrow, t - options.trailSec), t)
        const at = flightAt(flight, t)
        ctx.beginPath()
        ctx.arc(at.x * scale, at.y * scale, options.radius * dpr, 0, 2 * Math.PI)
        ctx.stroke()
      }
      // The hands as the pose model saw them, nearest in time.
      const pose = result.pose?.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a))
      if (layers.has('hands') && pose && Math.abs(pose.t - t) < 0.1) {
        ctx.strokeStyle = ctx.fillStyle = getComputedStyle(canvas).color
        ctx.lineWidth = 2 * dpr
        ctx.font = `${12 * dpr}px sans-serif`
        for (const hand of ['left', 'right'] as const) {
          const at = pose[hand]
          if (!at) continue
          ctx.strokeRect(at.x * scale - 6 * dpr, at.y * scale - 6 * dpr, 12 * dpr, 12 * dpr)
          ctx.fillText(hand === 'left' ? 'L' : 'R', at.x * scale + 9 * dpr, at.y * scale + 4 * dpr)
        }
      }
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
        <title>Throws over time, by hand</title>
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
            <Table.Th>Time</Table.Th>
            <Table.Th>Hand</Table.Th>
            <Table.Th>Throw</Table.Th>
            <Table.Th>Height</Table.Th>
            <Table.Th>vs typical</Table.Th>
            <Table.Th>Dwell</Table.Th>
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
                  {Math.round(flight.heightM * 100)} cm{flight.dropped ? ', dropped' : ''}
                </Table.Td>
                <Table.Td
                  c={off !== undefined && Math.abs(off) >= 0.2 ? warningTextColor : undefined}
                >
                  {off === undefined ? '' : `${off > 0 ? '+' : ''}${Math.round(off * 100)}%`}
                </Table.Td>
                <Table.Td>
                  {thr.dwell === undefined ? '' : `${Math.round(thr.dwell * 1000)} ms`}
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
 * ladder, and each throw's height and timing. A proof of concept under the
 * Dev group.
 */
export default function VideoTrackerPanel() {
  // ?src= opens a video served by this site straight away, for demos and tests.
  const [url, setUrl] = useState(
    () => new URLSearchParams(window.location.search).get('src') ?? undefined,
  )
  const [file, setFile] = useState<File>()
  const [width, setWidth] = useState<Quality>('Balanced')
  const [layers, setLayers] = useState<Layer[]>(['paths', 'hands'])
  const layerSet = useMemo(() => new Set(layers), [layers])
  const [labelling, setLabelling] = useState(LABEL_AS !== null)
  // How the user helps the tracker, if they do: the part to look at, the balls' colour.
  const [assist, setAssist] = useState<AssistMode>()
  const [region, setRegion] = useState<PictureRegion>()
  const [ballColor, setBallColor] = useState<PickedColor>()
  const [range, setRange] = useState<TimeRange>()
  const [overlay, setOverlay] = useState(DEFAULT_OVERLAY)
  // What the clip is called where its catches are kept: as asked, or as its file is.
  const clipName =
    LABEL_AS ?? file?.name.replace(/\.[^.]+$/, '') ?? url?.split('/').pop()?.split('.')[0] ?? 'clip'
  const catchLabels = useCatchLabels(clipName)
  const video = useRef<HTMLVideoElement>(null)
  const tracker = useVideoTracker()
  const { reset } = tracker

  useEffect(() => () => (url ? URL.revokeObjectURL(url) : undefined), [url])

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
  return (
    <Stack gap="md">
      <div>
        <Text fw={500}>What works best</Text>
        <List size="sm" c="dimmed">
          <List.Item>
            <b>Camera:</b> standing still, on a tripod or leaning on something, at 60 frames a
            second if it can.
          </List.Item>
          <List.Item>
            <b>Distance:</b> close enough that you fill most of the picture, with both hands and the
            top of the highest throw in it.
          </List.Item>
          <List.Item>
            <b>Props:</b> balls, all of one colour that stands out from the background, your skin
            and your clothes. White and grey balls are the hardest to pick out.
          </List.Item>
          <List.Item>
            <b>Background:</b> nothing else that moves: no grass or leaves in the wind, no people
            walking by.
          </List.Item>
          <List.Item>
            <b>Pattern:</b> throws that fly. A ball held or handed across (a 2 or a 1) is not seen,
            and a pattern with such beats may read as a simpler one in an uneven rhythm.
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
            setRegion(undefined)
            setBallColor(undefined)
            setRange(undefined)
            setFile(file)
            setUrl(URL.createObjectURL(file))
          }}
        >
          {(props) => (
            <Button {...props} leftSection={<UploadIcon />} variant="default">
              Choose a video
            </Button>
          )}
        </FileButton>
        <div>
          <SegmentedControl
            aria-label="Analysis quality"
            data={Object.keys(QUALITY_WIDTH)}
            value={width}
            onChange={(value) => setWidth(value as Quality)}
          />
          <Text size="xs" c="dimmed">
            Precise finds small or distant balls more surely and takes longer.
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
          Analyse
        </Button>
      </Group>

      {tracker.status === 'analysing' && (
        <Progress value={tracker.progress * 100} aria-label="Analysis progress" />
      )}
      {tracker.status === 'error' && (
        <Alert color={dangerColor} icon={<WarningIcon />} title="The analysis failed">
          {tracker.error}
        </Alert>
      )}

      {url && (
        <div>
          <div className={classes.stage}>
            {}
            <video ref={video} className={classes.video} src={url} controls playsInline muted />
            {result && (
              <TrackOverlay video={video} result={result} layers={layerSet} options={overlay} />
            )}
            {result && (
              <div className={classes.watermark} aria-hidden>
                <img src={faviconUrl} alt="" width={16} height={16} />
                juggle.ch
              </div>
            )}
            {labelling && <CatchClickLayer video={video} labels={catchLabels} />}
            {!labelling && (
              <AssistLayer
                video={video}
                mode={assist}
                region={region}
                onRegion={(marked) => {
                  setRegion(marked)
                  setAssist(undefined)
                }}
                onColor={(picked) => {
                  setBallColor(picked)
                  setAssist(undefined)
                }}
              />
            )}
          </div>
          {!labelling && (
            <AssistControls
              video={video}
              range={range}
              onRange={setRange}
              mode={assist}
              onMode={setAssist}
              region={region}
              onClearRegion={() => setRegion(undefined)}
              color={ballColor}
              onClearColor={() => setBallColor(undefined)}
            />
          )}
          <Switch
            mt="xs"
            label="Count the catches by hand"
            description="To check what the tracker finds against what you see"
            checked={labelling}
            onChange={(event) => setLabelling(event.currentTarget.checked)}
          />
          {labelling && (
            <CatchLabelControls
              video={video}
              clip={clipName}
              labels={catchLabels}
              onSpeed={(rate) => {
                if (video.current) video.current.playbackRate = rate
              }}
              onSeek={(t) => {
                const el = video.current
                if (!el) return
                el.pause()
                el.currentTime = t
              }}
              saveTo={LABEL_AS ? `/__dump/${encodeURIComponent(LABEL_AS)}.labels.json` : undefined}
            />
          )}
        </div>
      )}

      {result && analysis && (
        <>
          <Text>
            {analysis.balls} balls, {analysis.throws.length} throws
            {analysis.beatSec ? `, ${(1 / analysis.beatSec).toFixed(1)} beats a second` : ''}.{' '}
            <Text span c="dimmed">
              {result.frames} frames read, {Math.round(analysis.pxPerMetre)} pixels to the metre.{' '}
              {result.region
                ? `Looked at ${Math.round((100 * result.region.width * result.region.height) / (result.width * result.height))}% of the picture. `
                : ''}
              {result.decoder === 'webcodecs' ? 'Decoded from the file' : 'Stepped through'} in{' '}
              {seconds(result.timing.seek)} s, drawn in {seconds(result.timing.draw)} s, read in{' '}
              {seconds(result.timing.read)} s, compared in {seconds(result.timing.detect)} s,{' '}
              {result.poseInWorker ? 'waited for the hands' : 'the hands found in'}{' '}
              {seconds(result.timing.pose)} s, tracked in{' '}
              {seconds(result.timing.look + result.timing.track)} s.
            </Text>
          </Text>
          <Chip.Group multiple value={layers} onChange={(v) => setLayers(v as Layer[])}>
            <Group gap="xs" role="group" aria-label="Drawn over the video">
              <Chip value="paths">Flight paths</Chip>
              {result.pose && <Chip value="hands">Hands</Chip>}
              <Chip value="peaks">Peaks</Chip>
            </Group>
          </Chip.Group>
          <Group gap="lg" role="group" aria-label="How the overlay is drawn">
            <div>
              <Text size="xs" c="dimmed">
                Ring round a ball
              </Text>
              <Slider
                w={160}
                min={3}
                max={20}
                value={overlay.radius}
                onChange={(radius) => setOverlay((o) => ({ ...o, radius }))}
                label={(v) => `${v} px`}
                aria-label="Radius of the ring round a ball"
              />
            </div>
            <div>
              <Text size="xs" c="dimmed">
                Trail behind it
              </Text>
              <Slider
                w={160}
                min={0}
                max={1}
                step={0.05}
                value={overlay.trailSec}
                onChange={(trailSec) => setOverlay((o) => ({ ...o, trailSec }))}
                label={(v) => `${v.toFixed(2)} s`}
                aria-label="Length of the trail behind a ball"
              />
            </div>
          </Group>
          <FlightLadder video={video} result={result} />
          <VideoIdealLadder throws={analysis.throws} />
          <VideoPatternCheck analysis={analysis} />
          <VideoRhythm analysis={analysis} />
          <VideoHeatmap result={result} />
          <ThrowTable
            result={result}
            onSeek={(t) => {
              const el = video.current
              if (!el) return
              el.pause()
              el.currentTime = t
            }}
          />
        </>
      )}
      <ReferenceList items={REFERENCES} />
    </Stack>
  )
}
