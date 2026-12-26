import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react'
import {
  Alert,
  Anchor,
  Modal,
  Button,
  Divider,
  Paper,
  Stack,
  Text,
  Tooltip,
  UnstyledButton,
} from '@mantine/core'
import { ClipExportModal } from './ClipExportModal'
import {
  exportClip,
  useRunFinder,
  type JugglingRun,
  type RunFinderState,
} from '@gojuggle/video-tracker-react'
import { AnalyseIcon, CameraIcon, DownloadIcon, PlayIcon, WarningIcon } from '../icons'
import { dangerColor, recordingColor, warningColor } from '../colors'
import { useIsMobile } from '../hooks/useIsMobile'
import { loadLogo } from '../lib/practice/save'
import { useFullscreen } from '../lib/practice/fullscreen'
import { runReplayAction, usePracticeKeys, type PracticeAction } from '../lib/practice/keys'
import { cropRegion, isCropped } from '../lib/practice/crop'
import { clockWhole, rangeText, span, stamp } from '../lib/practice/format'
import { POSE } from '../lib/practice/pose'
import { runRange } from '../lib/practice/runs'
import { usePractice, type PracticeClip } from '../lib/practice/usePractice'
import { strokesImage, usePaint } from '../lib/practice/usePaint'
import { useReplay } from '../lib/practice/useReplay'
import { BufferMeter, CameraChoice, VideoPracticeSettings } from './VideoPracticeSettings'
import { RunChips, RunScanStatus } from './VideoRunSegments'
import { ShortcutHint } from './ShortcutHint'
import { StopButton, VideoStage } from './VideoStage'
import classes from './VideoPractice.module.css'
import { useTranslation } from 'react-i18next'

/**
 * Fewer frames a second than this and the stage says so: the camera is
 * asked for 30, and a laptop's in dim light gives 15.
 */
const LOW_FRAME_RATE = 24

/**
 * Practice mode of the Video app: the camera shown a few seconds late, so
 * that after a drop the juggler can walk over and still see it happen;
 * Stop turns the last stretch into a looping replay to scrub, step, trim,
 * save or hand to the analysis. Everything stays in the browser.
 *
 * `active` is whether the tab is showing: the camera and the buffer keep
 * running while it is not, so the replay is there when the user comes
 * back from the analysis.
 */
export function VideoPracticePanel({
  active,
  onAnalyse,
}: {
  active: boolean
  onAnalyse: (clip: PracticeClip) => void
}) {
  const { t } = useTranslation()
  const phone = useIsMobile()
  const practice = usePractice(phone)
  const { phase } = practice
  const root = useRef<HTMLDivElement>(null)
  const replay = useReplay(practice.replay?.url, practice.replay?.duration ?? 0, practice.delay, {
    range: practice.replay?.opening,
  })
  const paint = usePaint(practice.replay?.url)
  const [fullscreenChoice, setFullscreenChoice] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [cropEditing, setCropEditingState] = useState(false)
  /** Opens or closes the crop box; a picture not cropped yet gets a box inside it to take hold of. */
  const setCropEditing = (editing: boolean | ((was: boolean) => boolean)) => {
    const on = typeof editing === 'function' ? editing(cropEditing) : editing
    if (on && !cropEditing && !isCropped(practice.crop)) {
      practice.setCrop({ x: 0.15, y: 0.1, w: 0.7, h: 0.7 })
    }
    setCropEditingState(on)
  }
  const runs = useRunFinder()
  const { scan, reset: resetRuns } = runs
  // The runs of a replay that were not found while it was filmed are looked
  // for as soon as it is stopped on, in the part of the picture cropped by
  // then; back to live stops looking.
  const findRunsOf = useEffectEvent((url: string, file: Blob) => {
    if (practice.replay?.runs) return
    scan(url, { pose: POSE, file, region: cropRegion(practice.crop) })
  })
  const foundRuns = practice.replay?.runs ?? runs.result?.runs
  const stoppedUrl = phase === 'stopped' ? practice.replay?.url : undefined
  const stoppedBlob = practice.replay?.blob
  useEffect(() => {
    if (!stoppedUrl || !stoppedBlob) return
    findRunsOf(stoppedUrl, stoppedBlob)
    return resetRuns
  }, [stoppedUrl, stoppedBlob, resetRuns])
  const selectRun = (run: JugglingRun) =>
    replay.select(runRange(run, practice.replay?.duration ?? 0))
  const [saving, setSaving] = useState(false)
  const [clip, setClip] = useState<File>()
  const [saveError, setSaveError] = useState<string>()

  // A phone is full screen as soon as the camera is on; elsewhere it is the user's choice.
  const fullscreen =
    active && !clip && !saveError && phase !== 'idle' && (phone || fullscreenChoice)
  const leaveFullscreen = useCallback(() => {
    setFullscreenChoice(false)
    setSettingsOpen(false)
  }, [])
  useFullscreen(root, fullscreen, leaveFullscreen)

  /** What is cropped, in the picture's own sides (a mirrored view shows it flipped). */
  const pictureCrop = isCropped(practice.crop) ? practice.crop : undefined

  const analyse = () => {
    const replayNow = practice.replay
    if (!replayNow) return
    onAnalyse({
      blob: replayNow.blob,
      start: replay.range[0],
      end: replay.range[1],
      crop: pictureCrop,
    })
    setFullscreenChoice(false)
    setCropEditing(false)
  }

  const save = async () => {
    const replayNow = practice.replay
    if (!replayNow || saving) return
    if (replay.playing) replay.togglePlay()
    setSaving(true)
    setSaveError(undefined)
    try {
      const [start, end] = replay.range
      const blob = await exportClip(replayNow.blob, {
        start,
        end,
        crop: pictureCrop,
        overlay: strokesImage(paint.strokes, replayNow.width, replayNow.height),
        logo: await loadLogo(),
      })
      const name = `juggling-${stamp(new Date())}-${Math.round(end - start)}s.mp4`
      setClip(new File([blob], name, { type: 'video/mp4' }))
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : String(error))
    } finally {
      setSaving(false)
    }
  }

  const resume = () => {
    practice.resume()
  }

  usePracticeKeys(
    phase,
    active && !clip && !saveError && !phone && practice.supported,
    (action: PracticeAction) => {
      if (runReplayAction(action, replay)) return
      switch (action) {
        case 'stop':
          void practice.stop()
          break
        case 'live':
          resume()
          break
        case 'mirror':
          practice.setMirror(!practice.mirror)
          break
        case 'draw':
          if (phase === 'stopped') paint.setOn(!paint.on)
          break
        case 'crop':
          setCropEditing((editing) => !editing)
          break
        case 'fullscreen':
          setFullscreenChoice((on) => !on)
          setSettingsOpen(false)
          break
        case 'escape':
          if (cropEditing) setCropEditing(false)
          else if (paint.on) paint.setOn(false)
          else leaveFullscreen()
          break
      }
    },
  )

  if (!practice.supported) {
    return (
      <Alert
        color={warningColor}
        icon={<WarningIcon />}
        title={t('video.practice.notSupported')}
        maw={720}
      >
        {t('video.practice.needsSafari16')}
      </Alert>
    )
  }

  const { size, replay: frozen } = practice
  const live = phase === 'live'
  const stopped = phase === 'stopped'
  const aspect = size ? size.width / size.height : phone ? 3 / 4 : 16 / 9
  const stage = (
    <VideoStage
      picture={phase === 'idle' ? 'idle' : stopped ? 'replay' : 'live'}
      aspect={aspect}
      size={size}
      fullscreen={fullscreen}
      phone={phone}
      crop={practice.crop}
      onCrop={practice.setCrop}
      cropEditing={cropEditing}
      onCropEditing={setCropEditing}
      paint={paint}
      mirror={practice.mirror}
      onMirror={() => practice.setMirror(!practice.mirror)}
      onToggleFullscreen={() => {
        setFullscreenChoice(!fullscreen)
        setSettingsOpen(false)
      }}
      onSettings={() => setSettingsOpen((open) => !open)}
      chips={
        phase === 'idle' ? undefined : (
          <>
            <span className={`${classes.chip} ${classes.chipStrong}`}>
              <span className={live ? classes.dotLive : classes.dotReplay} />
              {live
                ? t('video.practice.delaySBehind', { delay: practice.delay })
                : replay.playing
                  ? t('video.practice.replaySpeed', { speed: replay.speed })
                  : t('video.practice.paused')}
            </span>
            {stopped && (
              <span className={classes.chip}>
                <span className={classes.dotLive} />
                {t('video.practice.stillRecording')}
              </span>
            )}
            {live && practice.frameRate !== undefined && practice.frameRate < LOW_FRAME_RATE && (
              <Tooltip
                label={t('video.practice.lowFrameRateHint', {
                  fps: Math.round(practice.frameRate),
                })}
                multiline
                w={260}
                withinPortal={false}
                events={{ hover: true, focus: true, touch: true }}
              >
                <UnstyledButton className={`${classes.chip} ${classes.chipHint}`}>
                  <WarningIcon size={14} className={classes.chipWarning} aria-hidden />
                  {t('video.practice.lowFrameRate', { fps: Math.round(practice.frameRate) })}
                </UnstyledButton>
              </Tooltip>
            )}
          </>
        )
      }
      idle={
        <>
          <CameraIcon size={40} aria-hidden />
          <Text maw={380} ta="center" className={classes.idleText}>
            {t('video.practice.propDeviceWhere', {
              device: phone ? t('video.practice.phone') : t('video.practice.laptop'),
            })}
          </Text>
        </>
      }
      live={{
        canvasRef: practice.canvasRef,
        countdown: live ? practice.delay - practice.elapsed : undefined,
        hint: t('video.practice.delaySClockWhole', {
          delay: practice.delay,
          clockWhole: clockWhole(Math.min(practice.buffered, practice.keep)),
        }),
        onStop: () => void practice.stop(),
      }}
      replay={
        // The last replay is kept after Live, but only a stopped view shows its controls.
        stopped && frozen
          ? {
              player: replay,
              src: frozen.url,
              duration: frozen.duration,
              thumbs: frozen.thumbs,
              runs: foundRuns,
              clipRow: (
                <>
                  <Button
                    size="compact-md"
                    variant="default"
                    className={classes.stageButton}
                    leftSection={<DownloadIcon />}
                    loading={saving}
                    onClick={() => void save()}
                  >
                    {t('common.save')}
                  </Button>
                  <Button size="compact-md" leftSection={<AnalyseIcon />} onClick={analyse}>
                    {t('video.analyse')}
                  </Button>
                  <ShortcutHint shortcut="Enter">
                    <Button
                      size="compact-md"
                      color={recordingColor}
                      leftSection={<PlayIcon />}
                      onClick={resume}
                    >
                      {t('common.backLive')}
                    </Button>
                  </ShortcutHint>
                </>
              ),
            }
          : undefined
      }
    />
  )

  const panelBody = (
    <Stack gap="md">
      {phase === 'idle' && (
        <>
          <Button
            h={48}
            fz="md"
            leftSection={<CameraIcon size={20} />}
            onClick={() => void practice.start()}
          >
            {t('video.practice.startCamera')}
          </Button>
          {practice.error && (
            <Alert color={warningColor} icon={<WarningIcon />} role="alert">
              {practice.error}
            </Alert>
          )}
          <CameraChoice camera={practice.camera} onChange={practice.setCamera} />
        </>
      )}

      {phase === 'live' && !fullscreen && (
        <StopButton onClick={() => void practice.stop()} h={72} fz={22} shortcut="Space" />
      )}

      {phase === 'stopped' && (
        <ClipPanel
          range={replay.range}
          duration={practice.replay?.duration ?? 0}
          keep={practice.keep}
          finder={runs}
          runs={foundRuns}
          onRun={selectRun}
          saving={saving}
          onStartHere={replay.startHere}
          onEndHere={replay.endHere}
          onSelectAll={replay.selectAll}
          onAnalyse={analyse}
          onSave={() => void save()}
          onResume={resume}
        />
      )}

      {phase === 'live' && <BufferMeter buffered={practice.buffered} keep={practice.keep} />}

      <VideoPracticeSettings practice={practice} phone={phone} />

      {phase === 'live' && !fullscreen && (
        <>
          <Divider />
          <div className={classes.session}>
            <Text size="xs" c="dimmed">
              {t('video.practice.camera')} {clockWhole(practice.elapsed)}
            </Text>
            <Anchor component="button" type="button" size="sm" onClick={practice.turnOff}>
              {t('video.practice.turnCameraOff')}
            </Anchor>
          </div>
        </>
      )}
    </Stack>
  )

  return (
    <div
      ref={root}
      className={fullscreen ? `${classes.root} ${classes.rootFull}` : classes.root}
      data-fullscreen={fullscreen || undefined}
    >
      {clip && <ClipExportModal clip={clip} onClose={() => setClip(undefined)} />}
      {saveError && (
        <Modal opened onClose={() => setSaveError(undefined)} title={t('video.tracker.notSaved')}>
          <Text role="alert" c={dangerColor}>
            {saveError}
          </Text>
        </Modal>
      )}
      <div className={classes.stageColumn}>{stage}</div>
      {fullscreen ? (
        settingsOpen && (
          <Paper
            className={phone ? `${classes.sheet} ${classes.sheetPhone}` : classes.sheet}
            p="md"
          >
            <div className={classes.sheetHead}>
              <Text fw={700}>{t('common.settings')}</Text>
              <Button variant="subtle" size="compact-sm" onClick={() => setSettingsOpen(false)}>
                {t('common.close')}
              </Button>
            </div>
            {panelBody}
          </Paper>
        )
      ) : (
        <div className={classes.panel}>{panelBody}</div>
      )}
    </div>
  )
}

/** The replay's side panel: the stretch kept and what to do with it. */
function ClipPanel({
  range,
  duration,
  keep,
  finder,
  runs,
  onRun,
  saving,
  onStartHere,
  onEndHere,
  onSelectAll,
  onAnalyse,
  onSave,
  onResume,
}: {
  range: readonly [number, number]
  duration: number
  keep: number
  /** The search through the replay, when its runs were not found while it was filmed. */
  finder: RunFinderState
  /** The runs of juggling in it, once they are known. */
  runs?: JugglingRun[]
  onRun: (run: JugglingRun) => void
  saving: boolean
  onStartHere: () => void
  onEndHere: () => void
  onSelectAll: () => void
  onAnalyse: () => void
  onSave: () => void
  onResume: () => void
}) {
  const { t } = useTranslation()
  return (
    <>
      <Paper p="sm">
        <Stack gap="xs">
          <div className={classes.clipHead}>
            <Text fw={600}>{t('video.practice.clip')}</Text>
            <Text size="sm" style={{ fontVariantNumeric: 'tabular-nums' }}>
              {rangeText(range)}
            </Text>
          </div>
          <div className={classes.pair}>
            <Button variant="default" size="xs" onClick={onStartHere}>
              {t('video.start')}
            </Button>
            <Button variant="default" size="xs" onClick={onEndHere}>
              {t('video.end')}
            </Button>
          </div>
          <div className={classes.clipHead}>
            <Text size="xs" c="dimmed">
              {t('video.practice.cutWholeSeconds')}
            </Text>
            <Anchor component="button" type="button" size="xs" onClick={onSelectAll}>
              {t('video.practice.select')} {span(Math.round(duration))}
            </Anchor>
          </div>
          {/* Nobody asked for the runs: where they cannot be found (offline, say) nothing is said. */}
          {(finder.status === 'scanning' || runs) && (
            <>
              <Text size="sm" fw={600}>
                {t('video.runs.title')}
              </Text>
              <RunScanStatus finder={finder} />
              {runs && <RunChips runs={runs} duration={duration} range={range} onSelect={onRun} />}
            </>
          )}
        </Stack>
      </Paper>
      <Stack gap="xs">
        <Button h={40} leftSection={<AnalyseIcon size={18} />} onClick={onAnalyse}>
          {t('video.practice.analyseClip')}
        </Button>
        <Button variant="default" leftSection={<DownloadIcon />} loading={saving} onClick={onSave}>
          {t('common.save')}
        </Button>
      </Stack>
      <Divider />
      <Stack gap={6}>
        <ShortcutHint shortcut="Enter">
          <Button variant="default" leftSection={<PlayIcon />} onClick={onResume}>
            {t('common.backLive')}
          </Button>
        </ShortcutHint>
        <Text size="xs" c="dimmed">
          {t('video.practice.recordingNeverStopped')} {span(keep)}.
        </Text>
      </Stack>
    </>
  )
}
