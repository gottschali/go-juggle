import { ActionIcon, Anchor, Button, Group, Paper, Stack, Text, Tooltip } from '@mantine/core'
import classes from './InstagramEmbed.module.css'
import { useInstagramAutoLoad } from '../hooks/useInstagramAutoLoad'
import { useState } from 'react'
import { CropIcon, PlayIcon } from '../icons'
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
  return (
    <Paper p="sm" maw={420}>
      <Stack gap="xs" align="flex-start">
        <Text fw={500}>{title}</Text>
        {loaded ? (
          <div className={cropped ? classes.cropped : classes.full}>
            <iframe
              src={`${postUrl}embed/`}
              title={title}
              scrolling={cropped ? 'no' : 'auto'}
              allow="encrypted-media; picture-in-picture"
            />
          </div>
        ) : (
          <Text size="sm" c="dimmed">
            {t('help.videoInstagramWhich')}
          </Text>
        )}
        <Group gap="sm" w="100%">
          <Button
            size="xs"
            variant={loaded ? 'subtle' : 'filled'}
            px={loaded ? 4 : undefined}
            leftSection={loaded ? undefined : <PlayIcon size={14} />}
            aria-expanded={loaded}
            onClick={() => setLoaded(!loaded)}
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
            <Tooltip label={t('help.cropInstagram')}>
              <ActionIcon
                variant={cropped ? 'light' : 'subtle'}
                aria-label={t('help.cropInstagram')}
                aria-pressed={cropped}
                onClick={() => setCropped(!cropped)}
              >
                <CropIcon size={16} />
              </ActionIcon>
            </Tooltip>
          )}
        </Group>
      </Stack>
    </Paper>
  )
}
