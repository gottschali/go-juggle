import { ActionIcon, Anchor, Button, Group, Paper, Stack, Text, Tooltip } from '@mantine/core'
import classes from './InstagramEmbed.module.css'
import { useInstagramAutoLoad } from '../hooks/useInstagramAutoLoad'
import { useRef, useState } from 'react'
import { useDisclosure } from '@mantine/hooks'
import { useFullscreen } from '../lib/practice/fullscreen'
import { CropIcon, ExitFullscreenIcon, FullscreenIcon, PlayIcon } from '../icons'
import { useTranslation } from 'react-i18next'

type InstagramEmbedProps = {
  postId: string
  kind?: 'p' | 'reel'
  title: string
}

/** Contact Instagram only after a one-time request or a saved browser opt-in. */
export function InstagramEmbed({ postId, kind = 'p', title }: InstagramEmbedProps) {
  const [autoLoad, setAutoLoad] = useInstagramAutoLoad()
  const postUrl = `https://www.instagram.com/${kind}/${postId}/`
  // A new post or a change in consent resets any one-time load or hide action.
  return (
    <InstagramPlayer
      key={`${postUrl}:${autoLoad}`}
      postUrl={postUrl}
      title={title}
      autoLoad={autoLoad}
      onAllow={() => setAutoLoad(true)}
    />
  )
}

function InstagramPlayer({
  postUrl,
  title,
  autoLoad,
  onAllow,
}: {
  postUrl: string
  title: string
  autoLoad: boolean
  onAllow: () => void
}) {
  const { t } = useTranslation()
  const [loaded, setLoaded] = useState(autoLoad)
  const [cropped, setCropped] = useState(true)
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
        <Text fw={500} maw="100%" truncate={expanded}>
          {title}
        </Text>
        {loaded ? (
          <div className={classes.stage}>
            <div className={cropped ? classes.cropped : classes.full}>
              <iframe
                src={`${postUrl}embed/`}
                title={title}
                scrolling={cropped ? 'no' : 'auto'}
                allow="autoplay 'none'; encrypted-media; picture-in-picture"
              />
            </div>
          </div>
        ) : (
          <Text size="sm" c="dimmed">
            {t('help.videoInstagramWhich')}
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
              setLoaded(!loaded)
            }}
          >
            {loaded ? t('help.hideVideo') : t('help.loadVideoInstagram')}
          </Button>
          {!loaded && !autoLoad && (
            <Button size="xs" variant="subtle" onClick={onAllow}>
              {t('help.alwaysLoadInstagram')}
            </Button>
          )}
          <Anchor href={postUrl} target="_blank" rel="nofollow noopener noreferrer" size="sm">
            {t('help.openInstagram')}
          </Anchor>
          {loaded && (
            <>
              <Tooltip withinPortal={!expanded} label={t('help.cropInstagram')}>
                <ActionIcon
                  variant={cropped ? 'light' : 'subtle'}
                  aria-label={t('help.cropInstagram')}
                  aria-pressed={cropped}
                  onClick={() => setCropped(!cropped)}
                >
                  <CropIcon size={16} />
                </ActionIcon>
              </Tooltip>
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
