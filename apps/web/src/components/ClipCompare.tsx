import {
  ActionIcon,
  Alert,
  Button,
  Group,
  Menu,
  NumberInput,
  Slider,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core'
import { useLocalStorage } from '@mantine/hooks'
import { useEffect, useImperativeHandle, useRef, useState, type Ref, type RefObject } from 'react'
import type { PatternAnimatorRef } from '@gojuggle/animator-react'
import { dangerColor } from '../colors'
import {
  AnimatorIcon,
  ClipLinkIcon,
  DropdownIcon,
  FrameBackIcon,
  FrameForwardIcon,
  PauseIcon,
  PlayIcon,
  SettingsIcon,
  UploadIcon,
} from '../icons'
import { decodeGif, fetchLojGif, type GifFrames } from '../lib/clipFrames'
import { useClipCompare, type Clip, type ClipControls } from '../hooks/useClipCompare'

// A clip beside the animation, the two on one clock, to make the animation
// look like the juggling in it: a Library of Juggling GIF for the review of
// its tricks, or a GIF or video of one's own. A period of the pattern is
// marked in the clip (where it starts and ends, and how many beats it is),
// and the animator is put at the beat each moment of the clip shows.
//
// Not there yet: a link (YouTube, Instagram) plays only in its site's own
// player, which can't be stepped a frame at a time from here, so such a clip
// is to be downloaded and uploaded; and another animation as the clip.
// video-tracker-core could mark the period from the throws it sees.

const seconds = (ms: number) => `${(ms / 1000).toFixed(2)} s`

/**
 * The clip beside the animation and its controls: where it comes from, the
 * clip stepping and playing with the animation, and the period marked in it.
 */
export function ClipComparePanel({
  ref,
  clip,
  onClip,
  lojGif,
  onRead,
  animator,
  pathBeats,
  tempo,
  builds,
  speed,
  onPlayingChange,
}: {
  /** The clip's transport, for the animator's own play button, keys and timeline. */
  ref?: Ref<ClipControls>
  clip: Clip | null
  onClip: (clip: Clip | null) => void
  /** A Library of Juggling GIF to offer, the trick's under review. */
  lojGif?: string
  /** Reads the movement from a GIF into the editor; left out, it isn't offered. */
  onRead?: (gif: GifFrames) => void
  /** The animator the clip drives, its hands' period, tempo and builds (useClipCompare). */
  animator: RefObject<PatternAnimatorRef | null>
  pathBeats: number | null
  tempo: number
  builds: number
  /** How fast the clip plays with the animation, the animator's speed. */
  speed: number
  onPlayingChange: (playing: boolean) => void
}) {
  // The clip's clock lives here, not in the page: it changes every frame, and
  // only this panel shows it.
  const cmp = useClipCompare(clip, animator, pathBeats, tempo, builds, speed)
  useImperativeHandle(ref, () => ({
    togglePlay: () => cmp.setPlaying((p) => !p),
    pause: () => cmp.setPlaying(false),
    step: cmp.step,
    seekBeat: cmp.seekBeat,
  }))
  useEffect(() => onPlayingChange(cmp.playing), [cmp.playing, onPlayingChange])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [linkOpen, setLinkOpen] = useState(false)
  // Lining the clip up with the animation, done once for a clip: its controls hidden after.
  const [setupOn, setSetupOn] = useLocalStorage({ key: 'clip-setup', defaultValue: false })
  const fileRef = useRef<HTMLInputElement>(null)
  const load = async (name: string, get: () => Promise<Clip>) => {
    setLoading(true)
    setError(null)
    setLinkOpen(false)
    try {
      onClip(await get())
    } catch (err) {
      setError(`Can't open ${name}: ${(err as Error).message}`)
    } finally {
      setLoading(false)
    }
  }
  const loadLoj = (url: string) =>
    load('the GIF', async () => ({
      kind: 'gif',
      name: 'Library of Juggling GIF',
      gif: await fetchLojGif(url),
    }))
  // the trick's GIF, as soon as the panel is open on it
  useEffect(() => {
    if (!lojGif) return
    let gone = false
    fetchLojGif(lojGif).then(
      (gif) => !gone && onClip({ kind: 'gif', name: 'Library of Juggling GIF', gif }),
      (err: unknown) => !gone && setError(`Can't open the GIF: ${(err as Error).message}`),
    )
    return () => {
      gone = true
    }
    // eslint-disable-next-line react/exhaustive-deps -- once per GIF
  }, [lojGif])
  const upload = (file: File | null) => {
    if (!file) return
    if (file.type === 'image/gif')
      void load(file.name, async () => ({
        kind: 'gif',
        name: file.name,
        gif: await decodeGif(await file.arrayBuffer()),
      }))
    else if (file.type.startsWith('video/'))
      void load(file.name, async () => ({
        kind: 'video',
        name: file.name,
        url: URL.createObjectURL(file),
      }))
    else setError(`Can't open ${file.name}: not a GIF or a video`)
  }
  // a video's object URL goes with the clip
  useEffect(() => {
    if (clip?.kind !== 'video') return
    return () => URL.revokeObjectURL(clip.url)
  }, [clip])

  const canvasRef = useRef<HTMLCanvasElement>(null)
  const gif = clip?.kind === 'gif' ? clip.gif : null
  useEffect(() => {
    if (gif) canvasRef.current?.getContext('2d')?.drawImage(gif.frames[cmp.frame], 0, 0)
  }, [gif, cmp.frame])

  return (
    <Stack gap="xs" h="100%">
      <Group gap="xs" justify="space-between" wrap="nowrap">
        <Text size="xs" fw={600} tt="uppercase" c="dimmed">
          Compare with a clip
        </Text>
        <Group gap={4} wrap="nowrap">
          {clip ? (
            <Tooltip label="Line the clip up with the animation: once, for a new clip">
              <ActionIcon
                variant={setupOn ? 'filled' : 'default'}
                aria-label="Line the clip up with the animation"
                aria-pressed={setupOn}
                onClick={() => setSetupOn((on) => !on)}
              >
                <SettingsIcon size={14} />
              </ActionIcon>
            </Tooltip>
          ) : null}
          <Menu position="bottom-end">
            <Menu.Target>
              <Button
                size="compact-xs"
                variant="default"
                loading={loading}
                rightSection={<DropdownIcon size={12} />}
                maw={200}
              >
                <Text size="xs" truncate>
                  {clip?.name ?? 'Choose a clip'}
                </Text>
              </Button>
            </Menu.Target>
            <Menu.Dropdown>
              {lojGif ? (
                <Menu.Item onClick={() => void loadLoj(lojGif)}>
                  The Library of Juggling GIF
                </Menu.Item>
              ) : null}
              {/* the file input lives outside the menu, which goes before a file is picked */}
              <Menu.Item
                leftSection={<UploadIcon size={14} />}
                onClick={() => fileRef.current?.click()}
              >
                Upload a GIF or video
              </Menu.Item>
              <Menu.Item leftSection={<ClipLinkIcon size={14} />} onClick={() => setLinkOpen(true)}>
                From a link
              </Menu.Item>
              <Menu.Item leftSection={<AnimatorIcon size={14} />} disabled>
                Another animation (later)
              </Menu.Item>
            </Menu.Dropdown>
          </Menu>
        </Group>
      </Group>
      <input
        ref={fileRef}
        type="file"
        accept="image/gif,video/*"
        hidden
        aria-label="Upload a GIF or video"
        onChange={(e) => {
          upload(e.currentTarget.files?.[0] ?? null)
          e.currentTarget.value = ''
        }}
      />

      {error ? (
        <Text size="xs" c={dangerColor}>
          {error}
        </Text>
      ) : null}

      {linkOpen ? (
        // A mockup of where a link goes, for later.
        <Alert title="From a link" withCloseButton onClose={() => setLinkOpen(false)}>
          <Stack gap="xs">
            <TextInput
              size="xs"
              aria-label="Link to a clip"
              placeholder="https://www.youtube.com/watch?v=..."
              disabled
            />
            <Text size="xs">
              Not yet. A YouTube or Instagram clip plays only in their own player, which can&apos;t
              be stepped a frame at a time from here: download the clip and upload it.
            </Text>
          </Stack>
        </Alert>
      ) : null}

      {clip ? (
        <>
          <div style={{ flex: 1, minHeight: 120, display: 'flex', justifyContent: 'center' }}>
            {clip.kind === 'gif' ? (
              <canvas
                ref={canvasRef}
                role="img"
                aria-label={clip.name}
                width={clip.gif.width}
                height={clip.gif.height}
                style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }}
              />
            ) : (
              // a juggling clip to compare movement with; its sound plays nothing here
              // oxlint-disable-next-line jsx-a11y/media-has-caption -- muted, no speech
              <video
                ref={cmp.videoRef}
                src={clip.url}
                muted
                loop
                playsInline
                onLoadedMetadata={(e) => cmp.onVideoMeta(e.currentTarget.duration)}
                style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }}
              />
            )}
          </div>
          <Group gap="xs" wrap="nowrap">
            <Group gap={4} wrap="nowrap">
              <ActionIcon
                variant="default"
                aria-label="Both a frame back"
                onClick={() => cmp.step(-1)}
              >
                <FrameBackIcon size={16} />
              </ActionIcon>
              <ActionIcon
                variant="default"
                aria-label={cmp.playing ? 'Pause both' : 'Play both'}
                onClick={() => cmp.setPlaying((p) => !p)}
              >
                {cmp.playing ? <PauseIcon size={16} /> : <PlayIcon size={16} />}
              </ActionIcon>
              <ActionIcon
                variant="default"
                aria-label="Both a frame forward"
                onClick={() => cmp.step(1)}
              >
                <FrameForwardIcon size={16} />
              </ActionIcon>
            </Group>
            <Slider
              aria-label="Where in the clip"
              flex={1}
              min={0}
              max={Math.max(cmp.length, 1)}
              step={1}
              value={cmp.t}
              onChange={cmp.seekTime}
              label={null}
              size="sm"
            />
            <Text size="xs" style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
              beat {cmp.beat.toFixed(2)} of {cmp.beats}
            </Text>
          </Group>
          {setupOn ? (
            <>
              <Stack gap={4}>
                <Text size="xs" fw={600}>
                  A period of the pattern in the clip
                </Text>
                <Group gap="xs" align="end">
                  <Tooltip label="Where a period starts: put the clip at a throw and mark it">
                    <Button size="compact-xs" variant="default" onClick={cmp.markStart}>
                      Starts here ({seconds(cmp.start)})
                    </Button>
                  </Tooltip>
                  <Tooltip label="Where it ends: the same hand making the same throw again">
                    <Button size="compact-xs" variant="default" onClick={cmp.markEnd}>
                      Ends here ({seconds(cmp.end)})
                    </Button>
                  </Tooltip>
                  <NumberInput
                    label="Beats in it"
                    size="xs"
                    w={90}
                    min={0.5}
                    step={1}
                    decimalScale={2}
                    value={cmp.beats}
                    onChange={(v) => typeof v === 'number' && v > 0 && cmp.setBeats(v)}
                  />
                  <Group gap={2} wrap="nowrap">
                    <Tooltip label="Shift the animation a frame back against the clip">
                      <ActionIcon
                        variant="default"
                        aria-label="Shift the animation a frame back"
                        onClick={() => cmp.shift(1)}
                      >
                        <FrameBackIcon size={14} />
                      </ActionIcon>
                    </Tooltip>
                    <Tooltip label="Shift the animation a frame forward against the clip">
                      <ActionIcon
                        variant="default"
                        aria-label="Shift the animation a frame forward"
                        onClick={() => cmp.shift(-1)}
                      >
                        <FrameForwardIcon size={14} />
                      </ActionIcon>
                    </Tooltip>
                  </Group>
                </Group>
              </Stack>
              {gif && onRead ? (
                <Tooltip label="The hands' movement read from the GIF, into the editor to correct">
                  <Button
                    size="xs"
                    variant="default"
                    style={{ alignSelf: 'flex-start' }}
                    onClick={() => {
                      setError(null)
                      try {
                        onRead(gif)
                      } catch (err) {
                        setError(`Can't read the GIF: ${(err as Error).message}`)
                      }
                    }}
                  >
                    Read the movement
                  </Button>
                </Tooltip>
              ) : null}
            </>
          ) : null}
        </>
      ) : !linkOpen && !loading ? (
        <Text size="xs" c="dimmed">
          A clip of the trick, a GIF or a video, plays beside the animation on one clock, to compare
          the two a frame at a time.
        </Text>
      ) : null}
    </Stack>
  )
}
