import { Button, Group, Stack, Text, TextInput } from '@mantine/core'
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { clipQueries, saveClip, type LocalClip } from '../lib/localClips'
import { formatClock } from '../lib/duration'
import { parseVideoStart } from '../lib/media'
import { ensureSession } from '../lib/session'
import { TrickPicker } from './TrickPicker'
import classes from './VideoEmbed.module.css'

/** Preview a gallery, camera or shared clip before keeping a copy in this browser. */
export function ClipEditor({
  video,
  previous,
  ownerId,
  trickId,
  onClose,
  onSaved,
}: {
  video: Blob
  previous?: LocalClip
  ownerId?: string
  trickId?: string
  onClose: () => void
  onSaved: (trickId: string) => void
}) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const [picked, setPicked] = useState('')
  const target = trickId ?? picked
  const [label, setLabel] = useState(previous?.label ?? '')
  const [start, setStart] = useState(
    previous?.startSeconds == null ? '' : formatClock(previous.startSeconds),
  )
  const player = useRef<HTMLVideoElement>(null)
  const [duration, setDuration] = useState<number>()
  const [unplayable, setUnplayable] = useState(false)
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  const seconds = parseVideoStart(start)
  const invalid =
    Boolean(start.trim()) && (seconds == null || (duration != null && seconds >= duration))
  useEffect(() => {
    const element = player.current
    if (!element) return
    const src = URL.createObjectURL(video)
    element.src = src
    return () => {
      element.removeAttribute('src')
      element.load()
      URL.revokeObjectURL(src)
    }
  }, [video])
  const save = async () => {
    setSaving(true)
    setFailed(false)
    try {
      const userId = ownerId ?? (await ensureSession(client)).id
      await saveClip(userId, target, video, label, seconds, previous)
      await client.invalidateQueries({ queryKey: clipQueries.all(userId) })
      onSaved(target)
    } catch {
      setFailed(true)
      setSaving(false)
    }
  }
  return (
    <Stack gap="sm">
      {!trickId && <TrickPicker value={picked} onChange={setPicked} size="sm" />}
      {!unplayable && (
        <video
          className={classes.video}
          style={{ maxHeight: '38dvh' }}
          controls
          playsInline
          muted
          preload="metadata"
          aria-label={t('clips.preview')}
          ref={player}
          onLoadedMetadata={({ currentTarget }) => {
            setDuration(currentTarget.duration)
            if (previous?.startSeconds != null) currentTarget.currentTime = previous.startSeconds
          }}
          onError={() => setUnplayable(true)}
        />
      )}
      {unplayable && (
        <Text role="alert" size="sm">
          {t('clips.unsupported')}
        </Text>
      )}
      <Group gap="xs" align="flex-start">
        <TextInput
          flex={1}
          miw={130}
          label={t('clips.label')}
          value={label}
          onChange={(e) => setLabel(e.currentTarget.value)}
        />
        <TextInput
          w={145}
          label={t('tricks.links.startTime')}
          value={start}
          onChange={(e) => setStart(e.currentTarget.value)}
          error={invalid && (seconds == null ? t('tricks.links.invalidTime') : t('clips.tooLate'))}
        />
      </Group>
      {!previous && (
        <Text size="sm" c="dimmed">
          {t('clips.localCopy', {
            size: new Intl.NumberFormat(undefined, {
              style: 'unit',
              unit: 'megabyte',
              maximumFractionDigits: 1,
            }).format(video.size / 1e6),
          })}
        </Text>
      )}
      {failed && (
        <Text role="alert" size="sm">
          {t('clips.failed')}
        </Text>
      )}
      <Group justify="flex-end">
        <Button variant="default" disabled={saving} onClick={onClose}>
          {t('common.cancel')}
        </Button>
        <Button
          disabled={!target || invalid || unplayable || duration == null}
          loading={saving}
          onClick={save}
        >
          {previous ? t('common.save') : t('clips.save')}
        </Button>
      </Group>
    </Stack>
  )
}
