import { ActionIcon, Tooltip } from '@mantine/core'
import { CheckIcon } from '@phosphor-icons/react/dist/icons/Check'
import { ShareNetworkIcon } from '@phosphor-icons/react/dist/icons/ShareNetwork'
import { useState } from 'react'

export interface ShareContent {
  title: string
  text: string
  url?: string
}

interface ShareButtonProps {
  /** Called on click so the content reflects the state at share time. */
  content: () => ShareContent
  size?: number
  className?: string
}

/**
 * Opens the native share sheet (Web Share API) where available; otherwise
 * falls back to copying the text and url to the clipboard.
 */
export function ShareButton({ content, size = 32, className }: ShareButtonProps) {
  const [copied, setCopied] = useState(false)

  const handleShare = async () => {
    const { title, text, url } = content()
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title, text, url })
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
      <ActionIcon variant="subtle" aria-label="Share" onClick={handleShare} className={className}>
        {copied ? <CheckIcon size={size} /> : <ShareNetworkIcon size={size} />}
      </ActionIcon>
    </Tooltip>
  )
}
