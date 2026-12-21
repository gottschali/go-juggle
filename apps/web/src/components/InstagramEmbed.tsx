import { ActionIcon, Anchor, Button, Group, Paper, Stack, Text, Tooltip } from '@mantine/core'
import classes from './InstagramEmbed.module.css'
import { useState } from 'react'
import { CropIcon, PlayIcon } from '../icons'
import { useTranslation } from 'react-i18next'

/**
 * An Instagram post or reel, loaded only when the visitor asks for it: until
 * then nothing is fetched from Instagram, so the privacy page's promise of
 * no third parties holds for everyone who doesn't. Instagram's own embed
 * page in an iframe (no Instagram script on ours); the server's
 * Content-Security-Policy allows frames from www.instagram.com for it.
 */
export function InstagramEmbed({
  postId,
  kind = 'p',
  title,
}: {
  postId: string
  kind?: 'p' | 'reel'
  title: string
}) {
  const { t } = useTranslation()
  const [loaded, setLoaded] = useState(false)
  const [cropped, setCropped] = useState(true)
  const postUrl = `https://www.instagram.com/${kind}/${postId}/`
  return (
    <Paper p="sm" maw={420}>
      <Stack gap="xs" align="flex-start">
        <Text fw={500}>{title}</Text>
        {loaded ? (
          <div className={cropped ? classes.cropped : classes.full}>
            <iframe
              src={`${postUrl}embed/`}
              title={title}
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
