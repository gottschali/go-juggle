import { ActionIcon, Tooltip } from '@mantine/core'
import { DoneIcon, ShareIcon } from '../icons'
import { useState } from 'react'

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
}

/**
 * Opens the native share sheet (Web Share API) where available, with the
 * content's files where the platform can share them; otherwise falls back
 * to copying the text and url to the clipboard.
 */
export function ShareButton({ content, size = 32, className }: ShareButtonProps) {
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

  return (
    <Tooltip label={copied ? 'Copied!' : 'Share'}>
      <ActionIcon aria-label="Share" onClick={handleShare} className={className}>
        {copied ? <DoneIcon size={size} /> : <ShareIcon size={size} />}
      </ActionIcon>
    </Tooltip>
  )
}
