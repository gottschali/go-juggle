import { Anchor, Button, Group, Menu, Modal, Stack, Text, Tooltip } from '@mantine/core'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  CameraIcon,
  LocalDeviceIcon,
  GalleryIcon,
  PasteIcon,
  YouTubeIcon,
  InstagramIcon,
  DeleteIcon,
  PlayIcon,
  VideoTrackerIcon,
} from '../icons'
import { clipQueries, deleteClip, type LocalClip } from '../lib/localClips'
import { formatSessionDateTime } from '../lib/practiceSession'
import { formatClock } from '../lib/duration'
import { MoreActionsMenu } from './MoreActionsMenu'
import { dangerMenuItemProps } from '../colors'
import { ClipEditor } from './ClipEditor'
import { DeleteConfirmModal } from './DeleteConfirmModal'

export type PasteAction = 'pasteYouTube' | 'pasteInstagram' | 'paste'

/** Personal clips stay separate from links that other readers of the trick can see. */
export function LocalClips({
  userId,
  trickId,
  onPaste,
}: {
  userId: string
  trickId: string
  onPaste?: (action: PasteAction) => void
}) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const clips = useQuery(clipQueries.forTrick(userId, trickId))
  const [selected, setSelected] = useState<{ video: Blob; previous?: LocalClip }>()
  const [removing, setRemoving] = useState<LocalClip>()
  const gallery = useRef<HTMLInputElement>(null)
  const camera = useRef<HTMLInputElement>(null)
  const pick = (input: HTMLInputElement) => {
    const video = input.files?.[0]
    input.value = ''
    if (video) setSelected({ video })
  }
  const close = () => setSelected(undefined)
  return (
    <Stack gap={4} align="flex-start">
      <input
        ref={gallery}
        aria-label={t('clips.gallery')}
        type="file"
        hidden
        accept="video/*"
        onChange={(e) => pick(e.currentTarget)}
      />
      <input
        ref={camera}
        aria-label={t('clips.record')}
        type="file"
        hidden
        accept="video/*"
        capture="environment"
        onChange={(e) => pick(e.currentTarget)}
      />
      <Menu>
        <Menu.Target>
          <Button size="xs" variant="light" leftSection={<VideoTrackerIcon size={16} />}>
            {t('clips.add')}
          </Button>
        </Menu.Target>
        <Menu.Dropdown>
          <Menu.Item
            leftSection={<GalleryIcon size={16} />}
            onClick={() => gallery.current?.click()}
          >
            {t('clips.gallery')}
          </Menu.Item>
          <Menu.Item leftSection={<CameraIcon size={16} />} onClick={() => camera.current?.click()}>
            {t('clips.record')}
          </Menu.Item>
          {onPaste && (
            <>
              <Menu.Divider />
              <Menu.Item
                leftSection={<YouTubeIcon size={16} weight="fill" />}
                onClick={() => onPaste('pasteYouTube')}
              >
                {t('clips.pasteYouTube')}
              </Menu.Item>
              <Menu.Item
                leftSection={<InstagramIcon size={16} />}
                onClick={() => onPaste('pasteInstagram')}
              >
                {t('clips.pasteInstagram')}
              </Menu.Item>
              <Menu.Item leftSection={<PasteIcon size={16} />} onClick={() => onPaste('paste')}>
                {t('clips.paste')}
              </Menu.Item>
            </>
          )}
        </Menu.Dropdown>
      </Menu>
      {clips.isError && <Text size="sm">{t('clips.unavailable')}</Text>}
      {clips.data?.map((clip) => {
        const label = clip.label || formatSessionDateTime(clip.savedAt)
        const remove = t('clips.delete', { label })
        return (
          <Group key={clip.id} w="100%" gap={4} wrap="nowrap">
            <Anchor
              component="button"
              type="button"
              size="sm"
              miw={0}
              onClick={() => setSelected({ video: clip.video, previous: clip })}
            >
              <Group component="span" gap={6} wrap="nowrap">
                <PlayIcon size={16} />
                <Text span inherit truncate>
                  {label}
                </Text>
              </Group>
            </Anchor>
            <Tooltip label={t('clips.device')}>
              <LocalDeviceIcon size={16} role="img" aria-label={t('clips.device')} tabIndex={0} />
            </Tooltip>
            <MoreActionsMenu label={label}>
              {clip.startSeconds != null && (
                <Menu.Label>
                  {t('tricks.links.cue', { time: formatClock(clip.startSeconds) })}
                </Menu.Label>
              )}
              <Menu.Item
                {...dangerMenuItemProps}
                leftSection={<DeleteIcon size={16} />}
                onClick={() => setRemoving(clip)}
              >
                {remove}
              </Menu.Item>
            </MoreActionsMenu>
          </Group>
        )
      })}
      {selected && (
        <Modal
          opened
          onClose={close}
          title={selected.previous?.label || t('clips.preview')}
          centered
        >
          <ClipEditor
            {...selected}
            ownerId={userId}
            trickId={trickId}
            onClose={close}
            onSaved={close}
          />
        </Modal>
      )}
      {removing && (
        <DeleteConfirmModal
          opened
          what={t('clips.thisClip')}
          onClose={() => setRemoving(undefined)}
          onConfirm={async () => {
            await deleteClip(userId, trickId, removing.id)
            await client.invalidateQueries({ queryKey: clipQueries.all(userId) })
          }}
        />
      )}
    </Stack>
  )
}
