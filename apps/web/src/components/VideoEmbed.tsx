import { ActionIcon, Anchor, Button, Group, Paper, Stack, Text, Tooltip } from '@mantine/core'
import classes from './VideoEmbed.module.css'
import { useVideoAutoLoad } from '../hooks/useVideoAutoLoad'
import { youtubeEmbedUrl, videoStartUrl } from '../lib/media'
import { useRef, useState } from 'react'
import { useDisclosure } from '@mantine/hooks'
import { useFullscreen } from '../lib/practice/fullscreen'
import { CropIcon, ExitFullscreenIcon, FullscreenIcon, PortraitVideoIcon, PlayIcon } from '../icons'
import { useTranslation } from 'react-i18next'

type InstagramEmbedProps = {
  postId: string
  kind?: 'p' | 'reel'
  title: string
}

/** Contact Instagram only after a one-time request or a saved browser opt-in. */
export function InstagramEmbed({ postId, kind = 'p', title }: InstagramEmbedProps) {
  const url = `https://www.instagram.com/${kind}/${postId}/`
  return <VideoEmbed provider="Instagram" title={title} url={url} src={`${url}embed/`} />
}

export function YouTubeEmbed({
  id,
  title,
  short,
  startSeconds,
}: {
  id: string
  title: string
  short: boolean
  startSeconds?: number
}) {
  const url = videoStartUrl(`https://www.youtube.com/watch?v=${id}`, startSeconds)
  return (
    <VideoEmbed
      provider="YouTube"
      title={title}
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
}: {
  host: string
  title: string
  url: string
  src: string
}) {
  return <VideoPlayer key={props.src} {...props} provider={host} autoLoad={false} />
}

type VideoProps = {
  provider: 'Instagram' | 'YouTube'
  url: string
  src: string
  title: string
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
  title,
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
  const [loaded, setLoaded] = useState(autoLoad)
  const [portrait, setPortrait] = useState(instagram || !!short)
  const cropped = instagram && portrait
  const layoutLabel = instagram ? t('help.cropInstagram') : t('help.portraitVideo')
  const root = useRef<HTMLDivElement>(null)
  const [expanded, { close, toggle }] = useDisclosure(false)
  useFullscreen(root, expanded, close)
  const fullscreenLabel = expanded ? t('common.exitFullScreen') : t('common.fullScreen')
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
        <Text fw={500} maw="100%" truncate={expanded} style={{ overflowWrap: 'anywhere' }}>
          {title}
        </Text>
        {loaded && direct ? (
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
        ) : loaded ? (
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
        ) : (
          <Text size="sm" c="dimmed">
            {t('help.videoCookies', { provider })}
          </Text>
        )}
        <Group gap={loaded ? 6 : 'sm'} w="100%" justify={expanded ? 'center' : 'flex-start'}>
          <Button
            size="xs"
            variant={loaded ? 'subtle' : 'filled'}
            px={loaded ? 4 : undefined}
            leftSection={loaded ? undefined : <PlayIcon size={14} />}
            aria-expanded={loaded}
            onClick={() => {
              close()
              setFailed(false)
              setLoaded(!loaded)
            }}
          >
            {loaded ? t('help.hideVideo') : t('help.loadVideo', { provider })}
          </Button>
          {!loaded && onAllow && !autoLoad && (
            <Button size="xs" variant="subtle" onClick={onAllow}>
              {t('help.alwaysLoadVideo')}
            </Button>
          )}
          <Anchor href={url} target="_blank" rel="nofollow noopener noreferrer" size="sm">
            {t('help.openVideo', { provider })}
          </Anchor>
          {loaded && !direct && (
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
        </Group>
      </Stack>
    </Paper>
  )
}
