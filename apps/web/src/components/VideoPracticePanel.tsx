import { useCallback, useRef, useState } from 'react'
import { Alert, Anchor, Button, Divider, Paper, Stack, Text } from '@mantine/core'
import { exportClip } from '@gojuggle/video-tracker-react'
import {
  AnalyseIcon,
  CameraIcon,
  DownloadIcon,
  DoneIcon,
  PlayIcon,
  ShareIcon,
  WarningIcon,
} from '../icons'
import { achievedColor, dangerColor, recordingColor, warningColor } from '../colors'
import { useIsMobile } from '../hooks/useIsMobile'
import { downloadBlob, loadLogo } from '../lib/practice/save'
import { useFullscreen } from '../lib/practice/fullscreen'
import { runReplayAction, usePracticeKeys, type PracticeAction } from '../lib/practice/keys'
import { isCropped } from '../lib/practice/crop'
import { clockWhole, rangeText, span, stamp } from '../lib/practice/format'
import { usePractice, type PracticeClip } from '../lib/practice/usePractice'
import { strokesImage, usePaint } from '../lib/practice/usePaint'
import { useReplay } from '../lib/practice/useReplay'
import { BufferMeter, CameraChoice, VideoPracticeSettings } from './VideoPracticeSettings'
import { StopButton, VideoStage } from './VideoStage'
import classes from './VideoPractice.module.css'
import { useTranslation } from 'react-i18next'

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
  const replay = useReplay(practice.replay?.url, practice.replay?.duration ?? 0, practice.delay)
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
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState<string>()
  const [saveError, setSaveError] = useState<string>()

  // A phone is full screen as soon as the camera is on; elsewhere it is the user's choice.
  const fullscreen = active && phase !== 'idle' && (phone || fullscreenChoice)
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
    setSaving(true)
    setSaved(undefined)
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
      const file = new File([blob], name, { type: 'video/mp4' })
      // A phone's share sheet can put the video in the gallery; a download goes to Files.
      if (phone && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file] })
      } else {
        downloadBlob(blob, name)
      }
      setSaved(name)
    } catch (error) {
      // Closing the share sheet is not a failure.
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        setSaveError(error instanceof Error ? error.message : String(error))
      }
    } finally {
      setSaving(false)
    }
  }

  const resume = () => {
    setSaved(undefined)
    practice.resume()
  }

  usePracticeKeys(phase, active && !phone && practice.supported, (action: PracticeAction) => {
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
  })

  if (!practice.supported) {
    return (
      <Alert
        color={warningColor}
        icon={<WarningIcon />}
        title={t(
          'video.practiceIsNotSupportedInThisBrowser',
          'Practice is not supported in this browser',
        )}
        maw={720}
      >
        {t(
          'video.itNeedsSafari164OrLaterOnIphoneAndIpadOr',
          'It needs Safari 16.4 or later on iPhone and iPad, or a recent Chrome, Edge or Firefox. Please update, or open this page on another device. Analysing a video still works.',
        )}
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
                ? t('video.delaySBehindLive', '{{delay}} s behind live', { delay: practice.delay })
                : replay.playing
                  ? t('video.replaySpeed2', 'Replay {{speed}}×', { speed: replay.speed })
                  : t('video.paused', 'Paused')}
            </span>
            {stopped && (
              <span className={classes.chip}>
                <span className={classes.dotLive} />
                {t('video.stillRecording', 'Still recording')}
              </span>
            )}
          </>
        )
      }
      idle={
        <>
          <CameraIcon size={40} aria-hidden />
          <Text maw={380} ta="center" className={classes.idleText}>
            {t(
              'video.videoPracticeSetupInstruction',
              'Prop the {{device}} up where it sees you, start the camera and step back. When you drop, walk over and press Stop. The drop is still on its way.',
              { device: phone ? t('video.phone', 'phone') : t('video.laptop', 'laptop') },
            )}
          </Text>
        </>
      }
      live={{
        canvasRef: practice.canvasRef,
        countdown: live ? practice.delay - practice.elapsed : undefined,
        hint: t('video.delaySDelayClockWholeKept', '{{delay}} s delay · {{clockWhole}} kept', {
          delay: practice.delay,
          clockWhole: clockWhole(Math.min(practice.buffered, practice.keep)),
        }),
        onStop: () => void practice.stop(),
      }}
      replay={
        frozen && {
          player: replay,
          src: frozen.url,
          duration: frozen.duration,
          thumbs: frozen.thumbs,
          clipRow: (
            <>
              <Button
                size="compact-md"
                variant="default"
                className={classes.stageButton}
                leftSection={phone ? <ShareIcon /> : <DownloadIcon />}
                loading={saving}
                onClick={() => void save()}
              >
                {phone ? t('common:save', 'Save') : t('video.download', 'Download')}
              </Button>
              <Button size="compact-md" leftSection={<AnalyseIcon />} onClick={analyse}>
                {t('video.analyse', 'Analyse')}
              </Button>
              <Button
                size="compact-md"
                color={recordingColor}
                leftSection={<PlayIcon />}
                onClick={resume}
              >
                {t('shared.live', 'Live')}
              </Button>
            </>
          ),
        }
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
            {t('video.startCamera', 'Start camera')}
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
        <StopButton
          onClick={() => void practice.stop()}
          h={72}
          fz={22}
          hint={phone ? undefined : 'Space'}
        />
      )}

      {phase === 'stopped' && (
        <ClipPanel
          range={replay.range}
          duration={practice.replay?.duration ?? 0}
          keep={practice.keep}
          phone={phone}
          saving={saving}
          saved={saved}
          saveError={saveError}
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
              {t('video.cameraOnFor', 'Camera on for')} {clockWhole(practice.elapsed)}
            </Text>
            <Anchor component="button" type="button" size="sm" onClick={practice.turnOff}>
              {t('video.turnCameraOff', 'Turn camera off')}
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
      <div className={classes.stageColumn}>{stage}</div>
      {fullscreen ? (
        settingsOpen && (
          <Paper
            className={phone ? `${classes.sheet} ${classes.sheetPhone}` : classes.sheet}
            p="md"
          >
            <div className={classes.sheetHead}>
              <Text fw={700}>{t('common:settings', 'Settings')}</Text>
              <Button variant="subtle" size="compact-sm" onClick={() => setSettingsOpen(false)}>
                {t('common:close', 'Close')}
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
  phone,
  saving,
  saved,
  saveError,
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
  phone: boolean
  saving: boolean
  saved?: string
  saveError?: string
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
            <Text fw={600}>{t('video.clip', 'Clip')}</Text>
            <Text size="sm" style={{ fontVariantNumeric: 'tabular-nums' }}>
              {rangeText(range)}
            </Text>
          </div>
          <div className={classes.pair}>
            <Button variant="default" size="xs" onClick={onStartHere}>
              {t('video.startHere', 'Start here')}
            </Button>
            <Button variant="default" size="xs" onClick={onEndHere}>
              {t('video.endHere', 'End here')}
            </Button>
          </div>
          <div className={classes.clipHead}>
            <Text size="xs" c="dimmed">
              {t('video.cutOnWholeSeconds', 'Cut on whole seconds.')}
            </Text>
            <Anchor component="button" type="button" size="xs" onClick={onSelectAll}>
              {t('video.selectAll', 'Select all')} {span(Math.round(duration))}
            </Anchor>
          </div>
        </Stack>
      </Paper>
      <Stack gap="xs">
        <Button h={40} leftSection={<AnalyseIcon size={18} />} onClick={onAnalyse}>
          {t('video.analyseThisClip', 'Analyse this clip')}
        </Button>
        <Button
          variant="default"
          leftSection={phone ? <ShareIcon /> : <DownloadIcon />}
          loading={saving}
          onClick={onSave}
        >
          {phone
            ? t('video.saveToPhotos', 'Save to Photos')
            : t('video.downloadMp4', 'Download MP4')}
        </Button>
        {saved && (
          <Text size="xs" c={achievedColor} role="status" className={classes.saved}>
            <DoneIcon /> {t('video.saved', '{{saved}} saved', { saved })}
          </Text>
        )}
        {saveError && (
          <Text size="xs" c={dangerColor} role="alert">
            {saveError}
          </Text>
        )}
      </Stack>
      <Divider />
      <Stack gap={6}>
        <Button variant="default" leftSection={<PlayIcon />} onClick={onResume}>
          {t('shared.backToLive', 'Back to live')}
        </Button>
        <Text size="xs" c="dimmed">
          {t(
            'video.recordingNeverStoppedThisReplayStays',
            'Recording never stopped. This replay stays available until it is older than',
          )}{' '}
          {span(keep)}.
        </Text>
      </Stack>
    </>
  )
}
