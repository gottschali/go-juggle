import { Spotlight, spotlight } from '@mantine/spotlight'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  apps,
  homeLink,
  isExternalLink,
  navGroups,
  type AppMeta,
  type NavItem,
} from '../appRegistry'
import { useDetectedSiteswap } from '../hooks/useDetectedSiteswap'
import {
  AboutIcon,
  ChangelogIcon,
  HelpIcon,
  JifIcon,
  LexiconIcon,
  PrivacyIcon,
  SearchIcon,
  type Icon,
} from '../icons'
import { searchGlossary } from '../lib/glossary'
import { helpArticleList } from '../lib/helpArticles'
import { glossaryHref, helpHref, siteswapInfoHref } from '../lib/routes'
import classes from './AppSpotlight.module.css'

const siteswapInfoApp = apps.find((app) => app.to === '/apps/info')!

/** The pages outside the navigation: the sidebar footer's, and the JIF page. */
const staticPageItems: { to: string; label: string; description: string; Icon: Icon }[] = [
  {
    to: '/help',
    label: 'Help',
    description: 'Every help article, and the glossary.',
    Icon: HelpIcon,
  },
  {
    to: '/about',
    label: 'About',
    description: 'What Go Juggle is, and how to get in touch.',
    Icon: AboutIcon,
  },
  {
    to: '/changelog',
    label: 'Changelog',
    description: "What's new, month by month.",
    Icon: ChangelogIcon,
  },
  {
    to: '/privacy',
    label: 'Privacy',
    description: 'What Go Juggle stores, and why.',
    Icon: PrivacyIcon,
  },
  {
    to: '/jif',
    label: 'JIF',
    description: 'The Juggling Interchange Format and its schema.',
    Icon: JifIcon,
  },
]

const actionsListId = 'app-spotlight-actions'

const navLabel = (item: NavItem) => ('navLabel' in item && item.navLabel) || item.label

/**
 * The app-wide search, opened with Ctrl+K (Cmd+K on a Mac) or the
 * `SearchButton`: the pages of the navigation, a siteswap typed in (its
 * Siteswap Info page), the help articles, the static pages (About,
 * Changelog, Privacy, JIF) and the glossary's terms. Mounted once, in the app
 * shell, as a chunk of its own: it, the spotlight's store and the glossary
 * stay out of the first load. So the button, in the first load, asks for it
 * by counting up `openRequests` rather than calling `spotlight.open()`.
 */
export default function AppSpotlight({
  extraPages = [],
  openRequests = 0,
}: {
  /** Pages beside Home and the navigation's, such as Admin for an admin. */
  extraPages?: AppMeta[]
  /** Opens the spotlight each time it goes up. */
  openRequests?: number
}) {
  useEffect(() => {
    if (openRequests > 0) spotlight.open()
  }, [openRequests])
  const [query, setQuery] = useState('')
  const navigate = useNavigate()
  const searchedSiteswap = useDetectedSiteswap(query, 150).info
  // Mantine selects the first action as the query changes, but a siteswap's
  // arrives later, once validated: select it then, so Enter opens it. Enter
  // clicks whichever action carries data-selected.
  useEffect(() => {
    if (!searchedSiteswap) return
    const list = document.getElementById(actionsListId)
    list?.querySelector('[data-selected]')?.removeAttribute('data-selected')
    list?.querySelector('[data-action]')?.setAttribute('data-selected', 'true')
  }, [searchedSiteswap])
  const needle = query.trim().toLowerCase()
  const matches = (item: NavItem) =>
    navLabel(item).toLowerCase().includes(needle) || item.label.toLowerCase().includes(needle)
  const pages = [homeLink, ...extraPages].filter(matches)
  const groups = navGroups
    .map((group) => ({ group, items: group.items.filter(matches) }))
    .filter(({ items }) => items.length > 0)
  // The static pages and help articles: by name, or (articles only) by
  // their summary, title matches first; a few, enough to find one.
  const staticMatches = staticPageItems.filter((p) => p.label.toLowerCase().includes(needle))
  const titleMatch = (a: (typeof helpArticleList)[number]) => a.title.toLowerCase().includes(needle)
  const articles = needle
    ? [
        ...helpArticleList.filter(titleMatch),
        ...helpArticleList.filter(
          (a) => !titleMatch(a) && a.summary.toLowerCase().includes(needle),
        ),
      ].slice(0, 5)
    : []
  // The glossary's terms too, after the pages: a few, enough to find one.
  const terms = searchGlossary(needle).slice(0, 5)

  const pageAction = (item: NavItem) => (
    <Spotlight.Action
      key={item.id}
      // The full name: out of the navigation, "Info" alone says too little.
      label={item.label}
      description={isExternalLink(item) ? undefined : item.description}
      leftSection={<item.Icon size={20} />}
      highlightQuery
      onClick={() =>
        isExternalLink(item)
          ? window.open(item.href, '_blank', 'noreferrer')
          : void navigate(item.to)
      }
    />
  )

  const empty =
    !searchedSiteswap &&
    pages.length + groups.length + staticMatches.length + articles.length + terms.length === 0

  return (
    <Spotlight.Root
      query={query}
      onQueryChange={setQuery}
      scrollable
      maxHeight={420}
      attributes={{ content: { 'aria-label': 'Search' } }}
      classNames={{ action: classes.action }}
    >
      <Spotlight.Search
        aria-label="Search pages, siteswaps and terms"
        placeholder="Search pages, siteswaps and terms"
        leftSection={<SearchIcon size={20} />}
      />
      <Spotlight.ActionsList id={actionsListId}>
        {searchedSiteswap ? (
          <Spotlight.Action
            label={`Siteswap Info: ${query.trim()}`}
            description={
              searchedSiteswap.name ||
              `${searchedSiteswap.props} ${searchedSiteswap.props === 1 ? 'prop' : 'props'}`
            }
            leftSection={<siteswapInfoApp.Icon size={20} />}
            onClick={() => void navigate(siteswapInfoHref(query.trim()))}
          />
        ) : null}
        {pages.map(pageAction)}
        {groups.map(({ group, items }) => (
          <Spotlight.ActionsGroup key={group.id} label={group.label}>
            {items.map(pageAction)}
          </Spotlight.ActionsGroup>
        ))}
        {articles.length > 0 ? (
          <Spotlight.ActionsGroup label="Help">
            {articles.map((article) => (
              <Spotlight.Action
                key={article.topic}
                label={article.title}
                description={article.summary}
                leftSection={<article.icon size={20} />}
                highlightQuery
                onClick={() => void navigate(helpHref(article.topic))}
              />
            ))}
          </Spotlight.ActionsGroup>
        ) : null}
        {staticMatches.length > 0 ? (
          <Spotlight.ActionsGroup label="About Go Juggle">
            {staticMatches.map((page) => (
              <Spotlight.Action
                key={page.to}
                label={page.label}
                description={page.description}
                leftSection={<page.Icon size={20} />}
                highlightQuery
                onClick={() => void navigate(page.to)}
              />
            ))}
          </Spotlight.ActionsGroup>
        ) : null}
        {terms.length > 0 ? (
          <Spotlight.ActionsGroup label="Glossary">
            {terms.map((term) => (
              <Spotlight.Action
                key={term.id}
                label={term.title}
                description={term.short}
                leftSection={<LexiconIcon size={20} />}
                highlightQuery
                onClick={() => void navigate(glossaryHref(term.id))}
              />
            ))}
          </Spotlight.ActionsGroup>
        ) : null}
        {empty ? <Spotlight.Empty>Nothing found</Spotlight.Empty> : null}
      </Spotlight.ActionsList>
    </Spotlight.Root>
  )
}
