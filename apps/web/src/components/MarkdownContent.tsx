import { Typography } from '@mantine/core'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import { createPortal } from 'react-dom'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { helpTopicOf } from '../lib/help'
import { renderMarkdown, type MarkdownOptions } from '../lib/markdown'
import { HelpPreview } from './HelpPreview'
import classes from './MarkdownContent.module.css'
import { Term } from './Term'

/**
 * One of the app's own Markdown documents, rendered. The content is ours
 * and bundled with the app, so its HTML is trusted. Links out open in a
 * new tab; links within the app navigate in place instead of reloading
 * it, except links to files the server serves (/jif/schema.json).
 * Headings carry anchors (lib/markdown), and the page scrolls to the one
 * the URL's hash names. Glossary words become a Term each, with its
 * tooltip, and links to help articles preview them (HelpPreview).
 */
export function MarkdownContent({
  markdown,
  ownTerm,
  math,
}: { markdown: string } & MarkdownOptions) {
  const navigate = useNavigate()
  const { hash } = useLocation()
  const html = useMemo(
    () =>
      renderMarkdown(markdown, { ownTerm, math }).replaceAll(
        '<a href="http',
        '<a target="_blank" rel="noreferrer" href="http',
      ),
    [markdown, ownTerm, math],
  )
  // The marked words (<span data-term>) and help links (<span
  // data-help-link>) are rendered into as Terms and HelpPreviews, before
  // the first paint, so the plain text never shows on its own.
  const contentRef = useRef<HTMLDivElement>(null)
  const [marked, setMarked] = useState<{ element: HTMLElement; text: string }[]>([])
  useLayoutEffect(() => {
    const elements = [
      ...(contentRef.current?.querySelectorAll<HTMLElement>('[data-term], [data-help-link]') ?? []),
    ]
    setMarked(
      elements.map((element) => {
        // Once only: the effect may run again (StrictMode) on a span React now fills.
        if (element.dataset.text === undefined) {
          element.dataset.text = element.textContent ?? ''
          element.textContent = ''
        }
        return { element, text: element.dataset.text }
      }),
    )
  }, [html])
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
        ref={contentRef}
        className={classes.content}
        role="presentation"
        onClick={onClick}
        dangerouslySetInnerHTML={{ __html: html }}
      />
      {marked.map(({ element, text }, index) => {
        const { term, helpLink } = element.dataset
        return createPortal(
          term ? (
            <Term id={term}>{text}</Term>
          ) : (
            <HelpPreview topic={helpTopicOf(helpLink!) ?? ''}>
              <Link to={helpLink!}>{text}</Link>
            </HelpPreview>
          ),
          element,
          index,
        )
      })}
    </Typography>
  )
}
