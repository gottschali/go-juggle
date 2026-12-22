import { Button, Container, Loader, Stack, Text, Title } from '@mantine/core'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation, useNavigate } from 'react-router-dom'
import { InstagramShare } from '../components/InstagramShare'
import { sharedInstagramLinks } from '../lib/media'
import { ClipEditor } from '../components/ClipEditor'
import { libraryHref, trickHref } from '../lib/routes'

export default function ReceiveVideoPage() {
  const { hash } = useLocation()
  return <ReceivedClip key={hash} id={hash.slice(1)} />
}

function ReceivedClip({ id }: { id: string }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const worker = navigator.serviceWorker?.controller
  const [video, setVideo] = useState<File | string[] | null | undefined>(
    id && worker ? undefined : null,
  )
  useEffect(() => {
    if (!id || !worker) return
    const channel = new MessageChannel()
    const timeout = setTimeout(() => setVideo(null), 5000)
    channel.port1.onmessage = (event) => {
      clearTimeout(timeout)
      setVideo(event.data instanceof File || Array.isArray(event.data) ? event.data : null)
    }
    // Wait past React's development-only setup/cleanup pair before consuming
    // the worker's single-use entry.
    const send = setTimeout(
      () => worker.postMessage({ type: 'take-shared-video', id }, [channel.port2]),
      0,
    )
    return () => {
      clearTimeout(send)
      clearTimeout(timeout)
      channel.port1.close()
    }
  }, [id, worker])
  const close = () => void navigate(libraryHref(), { replace: true })
  return (
    <Container size="xs">
      <Stack>
        <Title order={2}>{t(Array.isArray(video) ? 'instagramShare.title' : 'clips.add')}</Title>
        {video === undefined ? (
          <Loader />
        ) : Array.isArray(video) ? (
          <InstagramShare
            links={sharedInstagramLinks(video)}
            onCancel={close}
            onSaved={(trickId) => void navigate(trickHref(trickId), { replace: true })}
          />
        ) : video ? (
          <ClipEditor
            video={video}
            onClose={close}
            onSaved={(trickId) => void navigate(trickHref(trickId), { replace: true })}
          />
        ) : (
          <>
            <Text role="alert">{t('clips.expired')}</Text>
            <Button onClick={close}>{t('clips.openLibrary')}</Button>
          </>
        )}
      </Stack>
    </Container>
  )
}
