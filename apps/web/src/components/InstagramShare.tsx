import { Button, Loader, Radio, Select, Stack, Text } from '@mantine/core'
import { useIsMutating, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { trickLabel, trickQueries } from '../api/tricks'
import type { Trick } from '../api/types'
import { instagramMedia, youtubeMedia } from '../lib/media'
import { noun } from '../lib/noun'
import { ErrorText } from './ErrorAlert'
import { RequireSession } from './RequireSession'
import { AddLinkForm } from './TrickLinks'

interface Props {
  links: string[]
  onCancel: () => void
  onSaved: (trickId: string) => void
}

export function InstagramShare({ links, onCancel, onSaved }: Props) {
  const { t } = useTranslation()
  const [url, setUrl] = useState(links.length === 1 ? links[0] : '')
  const saving = useIsMutating({ mutationKey: ['add-trick-link'] }) > 0
  return (
    <Stack>
      {links.length === 0 ? (
        <Text role="alert">{t('instagramShare.invalid')}</Text>
      ) : links.length === 1 ? (
        <Text style={{ overflowWrap: 'anywhere' }}>{url}</Text>
      ) : (
        <Radio.Group label={t('instagramShare.choose')} value={url} onChange={setUrl}>
          <Stack gap="xs" mt="xs">
            {links.map((link) => (
              <Radio
                key={link}
                value={link}
                label={link}
                disabled={saving}
                style={{ overflowWrap: 'anywhere' }}
              />
            ))}
          </Stack>
        </Radio.Group>
      )}
      {url && (
        <RequireSession>
          <Destination url={url} saving={saving} onSaved={onSaved} />
        </RequireSession>
      )}
      <Button variant="default" disabled={saving} onClick={onCancel}>
        {t('common.cancel')}
      </Button>
    </Stack>
  )
}

function Destination({
  url,
  saving,
  onSaved,
}: {
  url: string
  saving: boolean
  onSaved: Props['onSaved']
}) {
  const { t } = useTranslation()
  const tricks = useQuery(trickQueries.list())
  const [id, setId] = useState<string | null>(null)
  const choices = tricks.data?.filter((trick) => trick.owned || trick.community) ?? []
  const selected = choices.find((trick) => trick.id === id)
  if (tricks.error) return <ErrorText error={tricks.error} />
  if (!tricks.data) return <Loader />
  if (!choices.length) return <Text>{t('instagramShare.empty')}</Text>
  return (
    <>
      <Select
        label={noun('trick', 1, 'title')}
        placeholder={t('common.whichTrick')}
        searchable
        disabled={saving}
        value={id}
        onChange={setId}
        data={choices.map((trick) => ({ value: trick.id, label: trickLabel(trick) }))}
      />
      {selected && <Review key={selected.id + url} trick={selected} url={url} onSaved={onSaved} />}
    </>
  )
}

function Review({ trick, url, onSaved }: { trick: Trick; url: string; onSaved: Props['onSaved'] }) {
  const { t } = useTranslation()
  const links = useQuery({ ...trickQueries.links(trick.id), refetchOnMount: 'always' })
  const error = links.error
  if (error) return <ErrorText error={error} />
  if (!links.data || links.isFetching) return <Loader />
  const yt = youtubeMedia(url)
  const duplicate = links.data.some(
    (link) =>
      link.kind === 'media' &&
      (yt
        ? youtubeMedia(link.url)?.id === yt.id
        : instagramMedia(link.url)?.postId === instagramMedia(url)?.postId),
  )
  return (
    <>
      <Text size="sm">{t('clips.linkVisibility')}</Text>
      {duplicate ? (
        <Text role="status">{t('instagramShare.duplicate')}</Text>
      ) : (
        <AddLinkForm trickId={trick.id} sharedUrl={url} onVideoAdded={() => onSaved(trick.id)} />
      )}
    </>
  )
}
