import { Spotlight, spotlight } from '@mantine/spotlight'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { listQueries } from '../api/lists'
import { trickQueries } from '../api/tricks'
import type { Trick } from '../api/types'
import {
  apps,
  homeLink,
  isExternalLink,
  navGroups,
  type AppMeta,
  type NavItem,
} from '../appRegistry'
import { useCurrentUser } from '../hooks/useCurrentUser'
import { useDetectedSiteswap } from '../hooks/useDetectedSiteswap'
import {
  AboutIcon,
  BlogIcon,
  ChangelogIcon,
  HelpIcon,
  JifIcon,
  LexiconIcon,
  PrivacyIcon,
  SearchIcon,
  type Icon,
} from '../icons'
import { listedPosts, matchesQuery } from '../lib/blog'
import { searchGlossary } from '../lib/glossary'
import { helpArticleList } from '../lib/helpArticles'
import {
  blogPostHref,
  glossaryHref,
  helpHref,
  listHref,
  pageLabel,
  siteswapInfoHref,
  trickHref,
} from '../lib/routes'
import classes from './AppSpotlight.module.css'
import { ListIcon } from './ListIcon'
import { useTranslation } from 'react-i18next'

const siteswapInfoApp = apps.find((app) => app.to === '/apps/info')!
const trickLibraryApp = apps.find((app) => app.to === '/apps/tricks')!

/** How many characters are typed before the user's lists and tricks are searched. */
const MIN_LIBRARY_QUERY = 2

/** The most lists, and tricks, offered for one query. */
const MAX_LIBRARY_RESULTS = 5

/**
 * The items whose name contains the needle (lower-cased), those starting
 * with it first, at most a few.
 */
function byName<T>(items: T[], name: (item: T) => string, needle: string): T[] {
  const starts: T[] = []
  const contains: T[] = []
  for (const item of items) {
    const at = name(item).toLowerCase().indexOf(needle)
    if (at === 0) starts.push(item)
    else if (at > 0) contains.push(item)
  }
  return [...starts, ...contains].slice(0, MAX_LIBRARY_RESULTS)
}

/** A trick with a name of its own, not one only named by its siteswap. */
const isNamedTrick = (trick: Trick): trick is Trick & { name: string } =>
  !!trick.name && trick.name.trim() !== (trick.siteswap ?? '')

/**
 * The pages outside the navigation (lib/routes' documentPages, which names
 * them): what each is for, and its icon.
 */
const staticPageItems: { to: string; label: string; description: string; Icon: Icon }[] = (
  [
    {
      to: '/help',
      description: 'Every help article, and the glossary.',
      Icon: HelpIcon,
    },
    {
      to: '/about',
      description: 'What Go Juggle is, and how to get in touch.',
      Icon: AboutIcon,
    },
    {
      to: '/blog',
      description: 'Explanations, trivia and news from the making of Go Juggle.',
      Icon: BlogIcon,
    },
    {
      to: '/changelog',
      description: "What's new, month by month.",
      Icon: ChangelogIcon,
    },
    {
      to: '/privacy',
      description: 'What Go Juggle stores, and why.',
      Icon: PrivacyIcon,
    },
    {
      to: '/jif',
      description: 'The Juggling Interchange Format and its schema.',
      Icon: JifIcon,
    },
  ] satisfies { to: string; description: string; Icon: Icon }[]
).map((item) => ({ ...item, label: pageLabel(item.to) ?? item.to }))

const actionsListId = 'app-spotlight-actions'

const navLabel = (item: NavItem) => ('navLabel' in item && item.navLabel) || item.label

/**
 * The app-wide search, opened with Ctrl+K (Cmd+K on a Mac) or the
 * `SearchButton`: the pages of the navigation, a siteswap typed in (its
 * Siteswap Info page), a signed-in user's own and followed lists and named tricks, the
 * help articles, the static pages (About, Blog, Changelog, Privacy, JIF),
 * the blog's posts and the glossary's terms.
 * Mounted once, in the app shell, as a chunk of its own: it, the
 * spotlight's store and the glossary stay out of the first load. So the button, in the first load, asks for it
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
  const { t } = useTranslation()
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
  // The user's own and followed lists and named tricks, from the reads the library and
  // the lists pages share (kept in IndexedDB, so usually already cached):
  // asked for only once a few characters are typed, never signed out.
  const signedIn = !!useCurrentUser().data
  const searchLibrary = signedIn && needle.length >= MIN_LIBRARY_QUERY
  const listsQuery = useQuery({ ...listQueries.list(), enabled: searchLibrary })
  const tricksQuery = useQuery({ ...trickQueries.list(), enabled: searchLibrary })
  const lists = useMemo(
    () =>
      searchLibrary && listsQuery.data
        ? byName(
            listsQuery.data.filter((list) => list.owned || list.following),
            (list) => list.name,
            needle,
          )
        : [],
    [searchLibrary, listsQuery.data, needle],
  )
  const tricks = useMemo(
    () =>
      searchLibrary && tricksQuery.data
        ? byName(tricksQuery.data.filter(isNamedTrick), (trick) => trick.name, needle)
        : [],
    [searchLibrary, tricksQuery.data, needle],
  )
  // Mantine selects the first action as the query changes, before results
  // fetched for it (the first search of a session) have arrived: once they
  // have, select the first action if nothing is, so Enter opens it.
  const libraryResults = lists.length + tricks.length
  useEffect(() => {
    if (libraryResults === 0) return
    const list = document.getElementById(actionsListId)
    if (!list || list.querySelector('[data-selected]')) return
    list.querySelector('[data-action]')?.setAttribute('data-selected', 'true')
  }, [libraryResults])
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
  // The blog's posts: by title, summary or tag, a few.
  const posts = needle
    ? listedPosts()
        .filter((post) => matchesQuery(post, needle))
        .slice(0, 5)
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
    pages.length +
      groups.length +
      libraryResults +
      staticMatches.length +
      articles.length +
      posts.length +
      terms.length ===
      0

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
        aria-label={t(
          'navigation.searchPagesSiteswapsAndTerms',
          'Search pages, siteswaps and terms',
        )}
        placeholder={t(
          'navigation.searchPagesSiteswapsAndTerms',
          'Search pages, siteswaps and terms',
        )}
        leftSection={<SearchIcon size={20} />}
      />
      <Spotlight.ActionsList id={actionsListId}>
        {searchedSiteswap ? (
          <Spotlight.Action
            label={t('navigation.siteswapInfoQuery', 'Siteswap Info: {{query}}', {
              query: query.trim(),
            })}
            description={
              searchedSiteswap.name ||
              t('shared.countProps', {
                defaultValue_one: '{{count}} prop',
                defaultValue_other: '{{count}} props',
                count: searchedSiteswap.props,
              })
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
        {lists.length > 0 ? (
          <Spotlight.ActionsGroup label={t('shared.lists', 'Lists')}>
            {lists.map((list) => (
              <Spotlight.Action
                key={list.id}
                label={list.name}
                description={t('shared.countTricks', {
                  defaultValue_one: '1 trick',
                  defaultValue_other: '{{count}} tricks',
                  count: list.itemCount,
                })}
                leftSection={<ListIcon name={list.icon} size={20} />}
                highlightQuery
                onClick={() => void navigate(listHref(list.id))}
              />
            ))}
          </Spotlight.ActionsGroup>
        ) : null}
        {tricks.length > 0 ? (
          <Spotlight.ActionsGroup label={t('shared.tricks', 'Tricks')}>
            {tricks.map((trick) => (
              <Spotlight.Action
                key={trick.id}
                label={trick.name}
                description={trick.siteswap ?? undefined}
                leftSection={<trickLibraryApp.Icon size={20} />}
                highlightQuery
                onClick={() => void navigate(trickHref(trick.id))}
              />
            ))}
          </Spotlight.ActionsGroup>
        ) : null}
        {articles.length > 0 ? (
          <Spotlight.ActionsGroup label={t('shared.help', 'Help')}>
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
          <Spotlight.ActionsGroup label={t('navigation.aboutGoJuggle', 'About Go Juggle')}>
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
        {posts.length > 0 ? (
          <Spotlight.ActionsGroup label={t('shared.blog', 'Blog')}>
            {posts.map((post) => (
              <Spotlight.Action
                key={post.slug}
                label={post.title}
                description={post.summary}
                leftSection={<BlogIcon size={20} />}
                highlightQuery
                onClick={() => void navigate(blogPostHref(post.slug))}
              />
            ))}
          </Spotlight.ActionsGroup>
        ) : null}
        {terms.length > 0 ? (
          <Spotlight.ActionsGroup label={t('navigation.glossary', 'Glossary')}>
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
        {empty ? (
          <Spotlight.Empty>{t('shared.nothingFound', 'Nothing found')}</Spotlight.Empty>
        ) : null}
      </Spotlight.ActionsList>
    </Spotlight.Root>
  )
}
