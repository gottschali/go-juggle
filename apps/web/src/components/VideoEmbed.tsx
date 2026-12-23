import { ActionIcon, Anchor, Menu, Group, Paper, Stack, Text, Tooltip } from '@mantine/core'
import classes from './VideoEmbed.module.css'
import { useVideoAutoLoad } from '../hooks/useVideoAutoLoad'
import { youtubeEmbedUrl, videoStartUrl } from '../lib/media'
import { useRef, useState, type ReactNode } from 'react'
import { useDisclosure } from '@mantine/hooks'
import { useFullscreen } from '../lib/practice/fullscreen'
import {
  CropIcon,
  CollapseIcon,
  ExitFullscreenIcon,
  FullscreenIcon,
  PortraitVideoIcon,
  PlayIcon,
  MoreIcon,
} from '../icons'
import { useTranslation } from 'react-i18next'

type VideoCredit = { url: string; label: string }

type VideoTitle = { title: string; status?: ReactNode; actions?: ReactNode; cue?: string | null }

type InstagramEmbedProps = VideoTitle & {
  credit?: VideoCredit
  postId: string
  kind?: 'p' | 'reel'
}

/** Contact Instagram only after a one-time request or a saved browser opt-in. */
export function InstagramEmbed({ postId, kind = 'p', ...props }: InstagramEmbedProps) {
  const url = `https://www.instagram.com/${kind}/${postId}/`
  return <VideoEmbed provider="Instagram" {...props} url={url} src={`${url}embed/`} />
}

export function YouTubeEmbed({
  id,
  short,
  startSeconds,
  ...props
}: VideoTitle & {
  id: string
  credit?: VideoCredit
  short: boolean
  startSeconds?: number
}) {
  const url = videoStartUrl(`https://www.youtube.com/watch?v=${id}`, startSeconds)
  return (
    <VideoEmbed
      provider="YouTube"
      {...props}
      url={url}
      src={youtubeEmbedUrl(id, startSeconds)}
      short={short}
    />
  )
}

/** Arbitrary hosts always require a click, even when social embeds are enabled. */
export function DirectVideoEmbed({
  host,
  ...props
}: VideoTitle & {
  host: string
  url: string
  src: string
}) {
  return <VideoPlayer key={props.src} {...props} provider={host} autoLoad={false} />
}

type VideoProps = VideoTitle & {
  credit?: VideoCredit
  provider: 'Instagram' | 'YouTube'
  url: string
  src: string
  short?: boolean
}

function VideoEmbed(props: VideoProps) {
  const [autoLoad, setAutoLoad] = useVideoAutoLoad(props.provider)
  return (
    <VideoPlayer
      key={`${props.src}:${autoLoad}`}
      {...props}
      autoLoad={autoLoad}
      onAllow={() => setAutoLoad(true)}
    />
  )
}

function VideoPlayer({
  provider,
  credit,
  title,
  status,
  actions,
  cue,
  url,
  src,
  short,
  autoLoad,
  onAllow,
}: Omit<VideoProps, 'provider'> & {
  provider: string
  autoLoad: boolean
  onAllow?: () => void
}) {
  const direct = !onAllow
  const [failed, setFailed] = useState(false)
  const instagram = provider === 'Instagram'
  const { t } = useTranslation()
  const focusToggle = useRef(false)
  function toggleRef(button: HTMLButtonElement | null) {
    if (button && focusToggle.current) {
      focusToggle.current = false
      button.focus({ preventScroll: true })
    }
  }
  function toggleVideo() {
    focusToggle.current = true
    close()
    setFailed(false)
    setPlayback(loaded ? 'hidden' : 'loaded')
  }
  const [playback, setPlayback] = useState<'initial' | 'loaded' | 'hidden'>(
    autoLoad ? 'loaded' : 'initial',
  )
  const loaded = playback === 'loaded'
  const [portrait, setPortrait] = useState(instagram || !!short)
  const cropped = instagram && portrait
  const layoutLabel = instagram ? t('help.cropInstagram') : t('help.portraitVideo')
  const root = useRef<HTMLDivElement>(null)
  const [expanded, { close, toggle }] = useDisclosure(false)
  useFullscreen(root, expanded, close)
  const fullscreenLabel = expanded ? t('common.exitFullScreen') : t('common.fullScreen')
  const openLabel = t('help.openVideo', { provider })
  const options = (
    <Menu position="bottom-end" withinPortal={!expanded}>
      <Menu.Target>
        <ActionIcon
          ml={loaded && !expanded ? 'auto' : undefined}
          aria-label={t('help.videoOptions', { title })}
        >
          <MoreIcon size={16} />
        </ActionIcon>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Item component="a" href={url} target="_blank" rel="nofollow noopener noreferrer">
          {openLabel}
        </Menu.Item>
        {credit && (
          <Menu.Item component="a" href={credit.url} target="_blank" rel="noopener noreferrer">
            {credit.label}
          </Menu.Item>
        )}
        {cue && <Menu.Label>{t('tricks.links.cue', { time: cue })}</Menu.Label>}
        {onAllow && !autoLoad && (
          <Menu.Item onClick={onAllow}>{t('help.alwaysLoadVideo')}</Menu.Item>
        )}
        {!expanded && actions}
      </Menu.Dropdown>
    </Menu>
  )
  if (!loaded) {
    const loadLabel = t('help.loadVideo', { provider })
    return (
      <Stack gap={2}>
        <Group gap={4} wrap="nowrap">
          <Tooltip label={loadLabel}>
            <Anchor
              component="button"
              type="button"
              ref={toggleRef}
              size="sm"
              aria-label={title + ' · ' + loadLabel}
              aria-expanded={false}
              onClick={toggleVideo}
              miw={0}
            >
              <Group component="span" wrap="nowrap" gap={6}>
                <PlayIcon size={16} />
                <Text span inherit truncate>
                  {title}
                </Text>
              </Group>
            </Anchor>
          </Tooltip>
          {status}
          {options}
        </Group>
        {!status && playback === 'initial' && (
          <Text size="xs" c="dimmed">
            {t('help.videoCookies', { provider })}
          </Text>
        )}
      </Stack>
    )
  }
  return (
    <Paper
      ref={root}
      p="sm"
      maw={expanded ? undefined : 420}
      className={expanded ? classes.expanded : undefined}
      onKeyDown={(event) => {
        if (expanded && event.key === 'Escape') {
          event.stopPropagation()
          close()
        }
      }}
    >
      <Stack gap="xs" align={expanded ? 'center' : 'flex-start'} h={expanded ? '100%' : undefined}>
        <Group gap={6} maw="100%">
          <Text fw={500} maw="100%" truncate={expanded} style={{ overflowWrap: 'anywhere' }}>
            {title}
          </Text>
          {status}
          {cue && (
            <Text size="xs" c="dimmed">
              {t('tricks.links.cue', { time: cue })}
            </Text>
          )}
        </Group>
        {direct ? (
          failed ? (
            <Text role="status" size="sm">
              {t('help.videoUnavailable')}
            </Text>
          ) : (
            <video
              className={classes.video}
              src={src}
              aria-label={title}
              controls
              playsInline
              muted
              preload="metadata"
              onError={() => setFailed(true)}
            />
          )
        ) : (
          <div className={classes.stage}>
            <div
              className={
                instagram
                  ? cropped
                    ? classes.cropped
                    : classes.full
                  : portrait
                    ? classes.short
                    : classes.youtube
              }
            >
              <iframe
                src={src}
                allowFullScreen={!instagram}
                title={title}
                scrolling={cropped ? 'no' : 'auto'}
                allow="autoplay 'none'; encrypted-media; picture-in-picture"
              />
            </div>
          </div>
        )}
        <Group gap={6} w="100%" justify={expanded ? 'center' : 'flex-start'}>
          {!direct && (
            <>
              {(instagram || !expanded) && (
                <Tooltip withinPortal={!expanded} label={layoutLabel}>
                  <ActionIcon
                    variant={portrait ? 'light' : 'subtle'}
                    aria-label={layoutLabel}
                    aria-pressed={portrait}
                    onClick={() => setPortrait(!portrait)}
                  >
                    {instagram ? <CropIcon size={16} /> : <PortraitVideoIcon size={16} />}
                  </ActionIcon>
                </Tooltip>
              )}
              <Tooltip withinPortal={!expanded} label={fullscreenLabel}>
                <ActionIcon aria-label={fullscreenLabel} onClick={toggle}>
                  {expanded ? <ExitFullscreenIcon size={16} /> : <FullscreenIcon size={16} />}
                </ActionIcon>
              </Tooltip>
            </>
          )}
          <Tooltip withinPortal={!expanded} label={t('help.collapseVideo')}>
            <ActionIcon
              ref={toggleRef}
              aria-label={t('help.collapseVideo')}
              aria-expanded
              onClick={toggleVideo}
            >
              <CollapseIcon size={16} />
            </ActionIcon>
          </Tooltip>
          {options}
        </Group>
      </Stack>
    </Paper>
  )
}
