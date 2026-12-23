import { Button, Modal, Stack, Text } from '@mantine/core'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { dangerColor } from '../colors'
import { DownloadIcon, ShareIcon } from '../icons'
import { downloadBlob } from '../lib/practice/save'
import { ClipEditor } from './ClipEditor'

/** Offer the finished MP4 on a fresh tap so sharing retains user activation after encoding. */
export function ClipExportModal({ clip, onClose }: { clip: File; onClose: () => void }) {
  const { t } = useTranslation()
  const [attaching, setAttaching] = useState(false)
  const [saveError, setSaveError] = useState<string>()
  const share = async () => {
    try {
      await navigator.share({ files: [clip] })
      onClose()
    } catch (error) {
      // Closing the share sheet is not a failure.
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        setSaveError(error instanceof Error ? error.message : String(error))
      }
    }
  }

  return (
    <Modal opened onClose={onClose} title={t('video.practice.clip')} centered>
      <Stack>
        {saveError && (
          <Text role="alert" c={dangerColor}>
            {saveError}
          </Text>
        )}
        {attaching ? (
          <ClipEditor video={clip} onClose={onClose} onSaved={onClose} />
        ) : (
          <>
            <Button onClick={() => setAttaching(true)}>{t('video.practice.attach')}</Button>
            <Button
              variant="default"
              leftSection={<DownloadIcon />}
              onClick={() => {
                downloadBlob(clip, clip.name)
                onClose()
              }}
            >
              {t('video.practice.downloadMP4')}
            </Button>
            {navigator.canShare?.({ files: [clip] }) && (
              <Button variant="default" leftSection={<ShareIcon />} onClick={() => void share()}>
                {t('common.share')}
              </Button>
            )}
          </>
        )}
      </Stack>
    </Modal>
  )
}
