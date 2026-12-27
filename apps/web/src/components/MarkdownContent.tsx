import { Typography } from '@mantine/core'
import {
  lazy,
  Suspense,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
} from 'react'
import { createPortal } from 'react-dom'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { markdownIcons } from '../iconSets'
import { helpTopicOf } from '../lib/help'
import { embedKind, linksOutInNewTab, renderMarkdown, type MarkdownOptions } from '../lib/markdown'
import { HelpPreview } from './HelpPreview'
import classes from './MarkdownContent.module.css'
import { SiteswapMention } from './SiteswapMention'
import { Term } from './Term'

// The embeds draw with the siteswap engine and the diagrams: a chunk of
// their own, loaded by a document that has one.
const MarkdownEmbed = lazy(() => import('./MarkdownEmbed'))

/**
 * One of the app's own Markdown documents, rendered. The content is ours
 * and bundled with the app, so its HTML is trusted. Links out open in a
 * new tab; links within the app navigate in place instead of reloading
 * it, except links to files the server serves (/jif/schema.json).
 * Headings carry anchors (lib/markdown), and the page scrolls to the one
 * the URL's hash names. Glossary words become a Term each, with its
 * tooltip, and links to help articles preview them (HelpPreview). A
 * `siteswap:` link is a pattern in the text (SiteswapMention). A fence
 * naming an embed (lib/markdown's embedKinds) shows it, live
 * (MarkdownEmbed). An `icon:` image draws a decorative inline icon.
 */
export function MarkdownContent({
  markdown,
  ownTerm,
  math,
  images,
  termIcons = false,
}: {
  markdown: string
  /** Each glossary word's icon before it, where its term has one. */
  termIcons?: boolean
} & MarkdownOptions) {
  const navigate = useNavigate()
  const { hash } = useLocation()
  const html = useMemo(
    () => linksOutInNewTab(renderMarkdown(markdown, { ownTerm, math, images })),
    [markdown, ownTerm, math, images],
  )
  // Fill the marked words, links, icons and embeds before the first paint.
  const contentRef = useRef<HTMLDivElement>(null)
  const [marked, setMarked] = useState<{ element: HTMLElement; text: string }[]>([])
  useLayoutEffect(() => {
    const elements = [
      ...(contentRef.current?.querySelectorAll<HTMLElement>(
        '[data-term], [data-help-link], [data-embed], [data-siteswap], [data-markdown-icon]',
      ) ?? []),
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
        const { term, helpLink, embed, pattern, options, siteswap, markdownIcon } = element.dataset
        if (markdownIcon !== undefined) {
          const Icon = markdownIcons.get(markdownIcon)
          return Icon ? createPortal(<Icon size="1em" weight="fill" />, element, index) : null
        }
        const kind = embedKind(embed)
        return createPortal(
          kind ? (
            <Suspense fallback={null}>
              <MarkdownEmbed kind={kind} pattern={pattern ?? ''} options={options} />
            </Suspense>
          ) : siteswap ? (
            <SiteswapMention pattern={siteswap} text={text} />
          ) : term ? (
            <Term id={term} withIcon={termIcons}>
              {text}
            </Term>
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
