import { Container, Typography } from '@mantine/core'
import { marked } from 'marked'
import { useMemo, type MouseEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import about from '../content/about.md?raw'
import changelog from '../content/changelog.md?raw'
import jif from '../content/jif.md?raw'
import privacy from '../content/privacy.md?raw'

/**
 * The static pages, written in Markdown under src/content. The content is
 * ours and bundled with the app, so its HTML is trusted.
 */
const staticPages = { about, changelog, jif, privacy } as const

type StaticPageName = keyof typeof staticPages

/** One static page, rendered from its Markdown. */
export function StaticPage({ name }: { name: StaticPageName }) {
  const navigate = useNavigate()
  const html = useMemo(
    () =>
      marked
        .parse(staticPages[name], { async: false })
        // Links out of the app open in a new tab.
        .replaceAll('<a href="http', '<a target="_blank" rel="noreferrer" href="http'),
    [name],
  )
  // Links within the app navigate in place instead of reloading it; links
  // to files the server serves (/jif/schema.json) load normally.
  const onClick = (event: MouseEvent<HTMLDivElement>) => {
    const link = (event.target as HTMLElement).closest('a')
    const href = link?.getAttribute('href')
    if (!href?.startsWith('/') || /\.\w+$/.test(href) || event.metaKey || event.ctrlKey || event.shiftKey) return
    event.preventDefault()
    navigate(href)
  }
  return (
    <Container size="sm" py="md">
      <Typography>
        <div onClick={onClick} dangerouslySetInnerHTML={{ __html: html }} />
      </Typography>
    </Container>
  )
}
