import { Anchor, Button, Paper, Stack, Text } from '@mantine/core'
import { useState } from 'react'
import { PlayIcon } from '../icons'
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
  const postUrl = `https://www.instagram.com/${kind}/${postId}/`
  return (
    <Paper p="sm" maw={420}>
      <Stack gap="xs" align="flex-start">
        {loaded ? (
          <iframe
            src={`${postUrl}embed/`}
            title={title}
            style={{ width: '100%', height: 640, border: 0, display: 'block' }}
            allow="encrypted-media; picture-in-picture"
          />
        ) : (
          <>
            <Text fw={500}>{title}</Text>
            <Text size="sm" c="dimmed">
              {t('help.videoInstagramWhich')}
            </Text>
            <Button size="xs" leftSection={<PlayIcon size={14} />} onClick={() => setLoaded(true)}>
              {t('help.loadVideoInstagram')}
            </Button>
          </>
        )}
        <Anchor href={postUrl} target="_blank" rel="nofollow noopener noreferrer" size="sm">
          {t('help.openInstagram')}
        </Anchor>
      </Stack>
    </Paper>
  )
}
