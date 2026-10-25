import { Typography } from '@mantine/core'
import { useEffect, useMemo, type MouseEvent } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { renderMarkdown } from '../lib/markdown'
import classes from './MarkdownContent.module.css'

/**
 * One of the app's own Markdown documents, rendered. The content is ours
 * and bundled with the app, so its HTML is trusted. Links out open in a
 * new tab; links within the app navigate in place instead of reloading
 * it, except links to files the server serves (/jif/schema.json).
 * Headings carry anchors (lib/markdown), and the page scrolls to the one
 * the URL's hash names.
 */
export function MarkdownContent({ markdown }: { markdown: string }) {
  const navigate = useNavigate()
  const { hash } = useLocation()
  const html = useMemo(
    () =>
      renderMarkdown(markdown).replaceAll(
        '<a href="http',
        '<a target="_blank" rel="noreferrer" href="http',
      ),
    [markdown],
  )
  useEffect(() => {
    if (!hash) return
    document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView()
  }, [hash, html])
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
      {/* Only delegates its links' clicks: the links take the keyboard
          themselves (Enter on a link fires click), so the wrapper has no role. */}
      <div
        className={classes.content}
        role="presentation"
        onClick={onClick}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </Typography>
  )
}
