import {
  Menu,
  Anchor,
  Button,
  Group,
  Image,
  Modal,
  Select,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core'
import { matches, useForm } from '@mantine/form'
import { DeleteConfirmModal } from './DeleteConfirmModal'
import { DeleteIcon, PublicIcon, PrivateIcon, EditIcon } from '../icons'
import { MoreActionsMenu } from './MoreActionsMenu'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { LocalClips, type PasteAction } from './LocalClips'
import { useCurrentUser } from '../hooks/useCurrentUser'
import { AddButton } from './AddButton'
import { ErrorText } from './ErrorAlert'
import { addTrickLink, setTrickLinkStart, removeTrickLink, trickQueries } from '../api/tricks'
import type { LinkKind, Trick, TrickLink } from '../api/types'
import mediaClasses from './TrickMedia.module.css'
import { uuidv7 } from '../lib/uuid'
import { dangerMenuItemProps } from '../colors'
import { EditableSectionTitle, SectionTitle } from './TrickSectionTitle'
import { DirectVideoEmbed, InstagramEmbed, YouTubeEmbed } from './VideoEmbed'
import { formatClock } from '../lib/duration'
import {
  directVideo,
  parseVideoStart,
  videoStartUrl,
  youtubeMedia,
  instagramMedia,
  isImageUrl,
  isOnWhite,
} from '../lib/media'
import { useTranslation } from 'react-i18next'
import { noun } from '../lib/noun'

function supportsStart({ kind, url }: { kind: LinkKind; url: string }) {
  return (
    kind === 'media' &&
    (!isImageUrl(url.trim()) ||
      instagramMedia(url.trim()) != null ||
      youtubeMedia(url.trim()) != null)
  )
}

function EditStart({
  trickId,
  link,
  onClose,
}: {
  trickId: string
  link: TrickLink
  onClose: () => void
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const initial = link.startSeconds == null ? '' : formatClock(link.startSeconds)
  const [value, setValue] = useState(initial)
  const seconds = parseVideoStart(value)
  const invalid = !!value.trim() && seconds == null
  const changed = seconds !== link.startSeconds
  const save = useMutation({
    mutationFn: () => setTrickLinkStart(trickId, link.id, seconds ?? null),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: trickQueries.links(trickId).queryKey })
      onClose()
    },
    meta: { showsError: true },
  })
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (changed && !invalid && !save.isPending) save.mutate()
      }}
    >
      <Group gap={4} align="flex-start">
        <TextInput
          size="xs"
          w={145}
          aria-label={t('tricks.links.startTime')}
          data-autofocus
          value={value}
          onChange={(e) => setValue(e.currentTarget.value)}
          error={invalid && t('tricks.links.invalidTime')}
        />
        {changed && (
          <Button size="xs" type="submit" disabled={invalid} loading={save.isPending}>
            {t('common.save')}
          </Button>
        )}
      </Group>
      <ErrorText error={save.error} />
    </form>
  )
}

function LinkItem({
  trickId,
  link,
  editable,
}: {
  trickId: string
  link: TrickLink
  editable: boolean
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [dialog, setDialog] = useState<'remove' | 'start'>()
  const close = () => setDialog(undefined)
  const actions = editable && (
    <>
      {supportsStart(link) && (
        <Menu.Item leftSection={<EditIcon size={16} />} onClick={() => setDialog('start')}>
          {t('tricks.links.editTime')}
        </Menu.Item>
      )}
      <Menu.Item
        {...dangerMenuItemProps}
        leftSection={<DeleteIcon size={16} />}
        onClick={() => setDialog('remove')}
      >
        {t('tricks.links.removeLink')}
      </Menu.Item>
    </>
  )
  return (
    <>
      <LinkContent link={link} actions={actions} />
      {dialog === 'start' && (
        <Modal opened onClose={close} title={t('tricks.links.startTime')} size="xs" centered>
          <EditStart trickId={trickId} link={link} onClose={close} />
        </Modal>
      )}
      {dialog === 'remove' && (
        <DeleteConfirmModal
          opened
          verb="remove"
          what={link.label || link.url}
          onClose={close}
          onConfirm={async () => {
            await removeTrickLink(trickId, link.id)
            await queryClient.invalidateQueries({ queryKey: trickQueries.links(trickId).queryKey })
          }}
        />
      )}
    </>
  )
}

function LinkContent({ link, actions }: { link: TrickLink; actions: ReactNode }) {
  const { t } = useTranslation()
  const Icon = link.private ? PrivateIcon : PublicIcon
  const visibility = t(link.private ? 'common.private' : 'common.public')
  const status = (
    <Tooltip label={visibility}>
      <Icon size={16} role="img" aria-label={visibility} tabIndex={0} />
    </Tooltip>
  )
  const options = actions && (
    <MoreActionsMenu label={link.label || link.url}>{actions}</MoreActionsMenu>
  )
  if (link.kind === 'media' && !supportsStart(link)) {
    return (
      <Stack gap={2}>
        <Image
          src={link.url}
          alt={link.label ?? t('tricks.links.animation')}
          fit="contain"
          mah={220}
          radius="sm"
          className={isOnWhite(link.url) ? mediaClasses.onWhite : undefined}
        />
        <Group gap={4} wrap="nowrap">
          <Text size="xs" c="dimmed" truncate>
            {link.label ?? link.url}
          </Text>
          {status}
          {options}
        </Group>
      </Stack>
    )
  }
  const media = link.kind === 'media'
  const instagram = media && instagramMedia(link.url)
  const youtube = media ? youtubeMedia(link.url) : null
  const startSeconds = link.startSeconds ?? youtube?.startSeconds
  const direct = media && !instagram && !youtube ? directVideo(link.url, startSeconds) : null
  const cue = startSeconds == null ? null : formatClock(startSeconds)
  const title =
    link.label ??
    (instagram
      ? t('help.jugglingInstagram')
      : youtube
        ? t('help.jugglingYouTube')
        : direct
          ? t('help.linkedVideo')
          : link.url)
  // The local Juggledex seed credits the person who submitted the link.
  const juggledex =
    import.meta.env.DEV && (instagram || youtube) && link.label?.match(/^Juggledex(?: · (.+))?$/)
  const credit = juggledex
    ? {
        url: 'https://skilldex.org/home',
        label: juggledex[1]
          ? t('tricks.links.juggledexCredit', { contributor: juggledex[1] })
          : t('tricks.links.juggledexSource'),
      }
    : undefined
  const displayTitle = credit ? t('tricks.links.demonstration') : title
  const videoProps = { title: displayTitle, status, actions, cue }
  const external = (
    <Group gap={4} wrap="nowrap">
      <Anchor
        href={media ? videoStartUrl(link.url, link.startSeconds) : link.url}
        target="_blank"
        rel="nofollow noopener noreferrer"
        size="sm"
        truncate
      >
        {displayTitle}
      </Anchor>
      {status}
      {options}
    </Group>
  )
  if (!media) return external
  return (
    <Stack gap={2}>
      {instagram ? (
        <InstagramEmbed
          credit={credit}
          kind={instagram.kind}
          postId={instagram.postId}
          {...videoProps}
        />
      ) : youtube ? (
        <YouTubeEmbed
          credit={credit}
          id={youtube.id}
          short={youtube.short}
          startSeconds={startSeconds}
          {...videoProps}
        />
      ) : direct ? (
        <DirectVideoEmbed {...direct} {...videoProps} />
      ) : (
        external
      )}
    </Stack>
  )
}

function formatSharedStart(url: string) {
  const start = youtubeMedia(url)?.startSeconds
  return start == null ? '' : formatClock(start)
}
export function AddLinkForm({
  trickId,
  onVideoAdded,
  sharedUrl,
  pasteAction,
}: {
  trickId: string
  onVideoAdded?: () => void
  sharedUrl?: string
  pasteAction?: PasteAction
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const form = useForm({
    initialValues: {
      kind: (onVideoAdded ? 'media' : 'source') as LinkKind,
      url: sharedUrl ?? '',
      label: '',
      start: sharedUrl ? formatSharedStart(sharedUrl) : '',
    },
    onValuesChange: (values, previous) => {
      if (values.url === previous.url) return
      const prior = youtubeMedia(previous.url.trim())?.startSeconds
      const next = youtubeMedia(values.url.trim())?.startSeconds
      if (
        next === prior ||
        (values.start && values.start !== (prior == null ? '' : formatClock(prior)))
      )
        return
      form.setFieldValue('start', next == null ? '' : formatClock(next))
    },
    validate: {
      start: (value, values) =>
        supportsStart(values) && value.trim() && parseVideoStart(value) == null
          ? t('tricks.links.invalidTime')
          : null,
      url:
        pasteAction === 'pasteYouTube'
          ? (value) => (youtubeMedia(value.trim()) ? null : t('clips.invalidYouTube'))
          : pasteAction === 'pasteInstagram'
            ? (value) => (instagramMedia(value.trim()) ? null : t('clips.invalidInstagram'))
            : matches(/^\s*https?:\/\//, t('tricks.links.linkStartsHttp')),
    },
  })

  const add = useMutation({
    mutationKey: ['add-trick-link', trickId],
    mutationFn: ({ kind, url, label, start }: typeof form.values) => {
      const clean = url.trim()
      const video = kind === 'media' ? (instagramMedia(clean) ?? youtubeMedia(clean)) : null
      return addTrickLink(trickId, {
        id: uuidv7(),
        kind,
        url: video?.url ?? clean,
        startSeconds: supportsStart({ kind, url }) ? parseVideoStart(start) : undefined,
        label: label.trim() || undefined,
      })
    },
    onSuccess: () => {
      onVideoAdded?.()
      // The kind stays: links often come in a run of one kind.
      if (!onVideoAdded) form.setValues({ url: '', label: '', start: '' })
      queryClient.invalidateQueries({ queryKey: trickQueries.links(trickId).queryKey })
    },
    meta: { showsError: true },
  })

  return (
    <form
      onSubmit={form.onSubmit((values) => {
        if (!add.isPending) add.mutate(values)
      })}
    >
      <Stack gap={4}>
        <Group gap={4} align="flex-start">
          {!onVideoAdded && (
            <Select
              size="xs"
              w={110}
              aria-label={t('tricks.links.linkKind')}
              {...form.getInputProps('kind')}
              allowDeselect={false}
              data={[
                { value: 'source', label: t('tricks.links.source') },
                { value: 'media', label: t('tricks.links.media') },
              ]}
            />
          )}
          {!sharedUrl && (
            <TextInput
              size="xs"
              data-autofocus={onVideoAdded ? true : undefined}
              placeholder={
                pasteAction === 'pasteYouTube'
                  ? 'https://youtu.be/...'
                  : pasteAction === 'pasteInstagram'
                    ? 'https://www.instagram.com/reel/...'
                    : 'https://...'
              }
              aria-label={t('tricks.links.linkURL')}
              {...form.getInputProps('url')}
              flex={2}
              miw={180}
            />
          )}
          <TextInput
            size="xs"
            placeholder={t('tricks.links.labelOptional')}
            aria-label={t('tricks.links.linkLabel')}
            {...form.getInputProps('label')}
            flex={1}
            miw={120}
          />
          {supportsStart(form.values) && (
            <TextInput
              size="xs"
              w={145}
              aria-label={t('tricks.links.startTime')}
              data-autofocus
              {...form.getInputProps('start')}
            />
          )}
          {sharedUrl ? (
            <Button fullWidth type="submit" loading={add.isPending}>
              {t('tricks.links.addLink')}
            </Button>
          ) : (
            <AddButton
              label={t('tricks.links.addLink')}
              size="xs"
              variant="light"
              loading={add.isPending}
            />
          )}
        </Group>
        <ErrorText error={add.error} />
      </Stack>
    </form>
  )
}

/**
 * Sources are listed as links; images and supported videos render inline.
 * Personal links have their own controls, including on community tricks,
 * and removal asks for confirmation.
 */
export function TrickLinks({
  trick,
  editing,
  listId,
}: {
  trick: Trick
  editing: boolean
  listId?: string
}) {
  const { t } = useTranslation()
  const linksQuery = useQuery(trickQueries.links(trick.id, listId))
  const [adding, setAdding] = useState(false)
  const [pasting, setPasting] = useState<PasteAction>()
  const user = useCurrentUser().data
  const links = linksQuery.data ?? []
  const media = links.filter((l) => l.kind === 'media')
  const sources = links.filter((l) => l.kind === 'source')
  if (links.length === 0 && !trick.owned && !user) return null
  const editable = trick.owned && editing
  const canPaste = trick.owned || trick.community

  return (
    <Stack gap={4}>
      {trick.owned ? (
        <EditableSectionTitle
          addLabel={t('tricks.links.addA')}
          adding={adding}
          editing={editing}
          onToggle={() => setAdding((a) => !a)}
        >
          {noun('link', 2, 'title')}
        </EditableSectionTitle>
      ) : (
        <SectionTitle>{noun('link', 2, 'title')}</SectionTitle>
      )}
      {user && (
        <LocalClips
          key={user.id + trick.id}
          userId={user.id}
          trickId={trick.id}
          onPaste={canPaste ? setPasting : undefined}
        />
      )}
      {pasting && canPaste && (
        <Modal opened onClose={() => setPasting(undefined)} title={t(`clips.${pasting}`)} centered>
          <Stack gap="xs">
            <Text size="sm">{t('clips.linkVisibility')}</Text>
            <AddLinkForm
              trickId={trick.id}
              pasteAction={pasting}
              onVideoAdded={() => setPasting(undefined)}
            />
          </Stack>
        </Modal>
      )}
      {[...media, ...sources].map((l) => (
        <LinkItem key={l.id} trickId={trick.id} link={l} editable={!!l.private || editable} />
      ))}
      {media.some(
        (l) =>
          supportsStart(l) && (instagramMedia(l.url) || youtubeMedia(l.url) || directVideo(l.url)),
      ) && (
        <Text size="xs" c="dimmed">
          {t('tricks.links.cookies')}
        </Text>
      )}
      {links.length === 0 && editable ? (
        <Text size="xs" c="dimmed">
          {t('common.noEntityYet', { entity: noun('link', 0) })}
        </Text>
      ) : null}
      {trick.owned && (editing || adding) ? <AddLinkForm trickId={trick.id} /> : null}
    </Stack>
  )
}
