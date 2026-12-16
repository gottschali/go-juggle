import { ActionIcon, Button, Tooltip } from '@mantine/core'
import { DoneIcon, ShareIcon } from '../icons'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

export interface ShareContent {
  title: string
  text: string
  url?: string
  /** Attached where the share target takes files (`navigator.canShare`), e.g. an image of the pattern. */
  files?: File[]
}

interface ShareButtonProps {
  /** Called on click so the content reflects the state at share time. */
  content: () => ShareContent
  size?: number
  className?: string
  /**
   * A button with this text beside the icon, for where sharing is the
   * point (the end of a blog post), rather than the bare icon.
   */
  label?: string
}

/**
 * Opens the native share sheet (Web Share API) where available, with the
 * content's files where the platform can share them; otherwise falls back
 * to copying the text and url to the clipboard. An icon by default; with
 * a `label`, a button saying it.
 */
export function ShareButton({ content, size = 32, className, label }: ShareButtonProps) {
  const { t } = useTranslation()
  const [copied, setCopied] = useState(false)

  const handleShare = async () => {
    const { title, text, url, files } = content()
    if (typeof navigator.share === 'function') {
      const data: ShareData = { title, text, url }
      if (files?.length && navigator.canShare?.({ files })) data.files = files
      try {
        await navigator.share(data)
      } catch {
        // Dismissing the share sheet rejects with AbortError; nothing to do.
      }
      return
    }
    await navigator.clipboard.writeText(url ? `${text}\n${url}` : text)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  const icon = copied ? <DoneIcon size={size} /> : <ShareIcon size={size} />
  if (label)
    return (
      <Button variant="light" leftSection={icon} onClick={handleShare} className={className}>
        {copied ? t('sharing.linkCopied', 'Link copied') : label}
      </Button>
    )
  return (
    <Tooltip label={copied ? t('shared.copied2', 'Copied!') : t('common:share', 'Share')}>
      <ActionIcon
        aria-label={t('common:share', 'Share')}
        onClick={handleShare}
        className={className}
      >
        {icon}
      </ActionIcon>
    </Tooltip>
  )
}
