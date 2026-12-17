import { Button, FileInput, Group, Image, Modal, Stack } from '@mantine/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { listQueries, updateList } from '../api/lists'
import { prepareWebP, uploadMedia } from '../api/media'
import type { TrickList } from '../api/types'
import { ErrorAlert } from './ErrorAlert'
import { useTranslation } from 'react-i18next'
import { failedText } from '../lib/translationText'

/** Lets a list owner preview, replace, or remove the image above their list. */
export function ListHeaderImageModal({
  list,
  onClose,
  canReplace,
}: {
  list: TrickList
  onClose: () => void
  canReplace: boolean
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<string>()
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview)
    },
    [preview],
  )
  const chooseFile = (next: File | null) => {
    setFile(next)
    setPreview(next ? URL.createObjectURL(next) : undefined)
  }

  const save = useMutation({
    mutationFn: async (image: File | null) => {
      const url = image ? await uploadMedia('list_header', await prepareWebP(image, 1600)) : ''
      return updateList(list.id, { headerImageUrl: url })
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(listQueries.detail(updated.id).queryKey, updated)
      void queryClient.invalidateQueries({ queryKey: listQueries.all() })
      onClose()
    },
  })
  const src = file ? preview : list.headerImageUrl

  return (
    <Modal
      opened
      onClose={save.isPending ? () => undefined : onClose}
      title={t('lists.headerImage.headerImage')}
    >
      <Stack gap="sm">
        {src ? <Image src={src} alt="" h={140} fit="cover" radius="md" /> : null}
        {canReplace ? (
          <FileInput
            label={t('common.chooseImage')}
            accept="image/jpeg,image/png,image/webp"
            value={file}
            onChange={chooseFile}
            disabled={save.isPending}
          />
        ) : null}
        <ErrorAlert
          error={save.error}
          title={failedText('save', t('lists.headerImage.theHeader'))}
        />
        <Group justify="flex-end">
          {list.headerImageUrl ? (
            <Button variant="subtle" disabled={save.isPending} onClick={() => save.mutate(null)}>
              {t('lists.headerImage.removeImage')}
            </Button>
          ) : null}
          {canReplace ? (
            <Button disabled={!file} loading={save.isPending} onClick={() => save.mutate(file)}>
              {t('lists.headerImage.saveImage')}
            </Button>
          ) : null}
        </Group>
      </Stack>
    </Modal>
  )
}
