import { Typography } from '@mantine/core'
import { marked } from 'marked'
import { useMemo, type MouseEvent } from 'react'
import { useNavigate } from 'react-router-dom'

/**
 * One of the app's own Markdown documents, rendered. The content is ours
 * and bundled with the app, so its HTML is trusted. Links out open in a
 * new tab; links within the app navigate in place instead of reloading
 * it, except links to files the server serves (/jif/schema.json).
 */
export function MarkdownContent({ markdown }: { markdown: string }) {
  const navigate = useNavigate()
  const html = useMemo(
    () =>
      marked
        .parse(markdown, { async: false })
        .replaceAll('<a href="http', '<a target="_blank" rel="noreferrer" href="http'),
    [markdown],
  )
  const onClick = (event: MouseEvent<HTMLDivElement>) => {
    const link = (event.target as HTMLElement).closest('a')
    const href = link?.getAttribute('href')
    if (
      !href?.startsWith('/') ||
      /\.\w+$/.test(href) ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey
    )
      return
    event.preventDefault()
    navigate(href)
  }
  return (
    <Typography>
      <div onClick={onClick} dangerouslySetInnerHTML={{ __html: html }} />
    </Typography>
  )
}
