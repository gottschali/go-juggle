// The help articles' file format, read both by the app (pages/HelpPage)
// and by the build (the `help` plugin in vite.config.ts), which fails on a
// malformed article. So this module imports nothing of the app's but the
// front matter parser, which imports nothing either.
//
// An article is a Markdown file under src/content/help, named after its
// topic, that opens with front matter and then its title:
//
//   ---
//   icon: GoalIcon
//   summary: What a link to the article previews, if not its first paragraph.
//   ---
//
//   # Goals
//
//   A goal is what you are aiming for on one trick. ...

import { parseFrontMatter, type FrontMatter } from './frontMatter.ts'
import i18next from 'i18next'

/** An article as a link's preview needs it: no body. */
export interface HelpArticleInfo {
  /** The file name without .md, and the article's path segment (/help/goals). */
  topic: string
  /** The article's # heading. */
  title: string
  /** The name of the icon, an export of src/icons.ts such as GoalIcon. */
  icon: string
  /** Plain text: the `summary`, or else the article's first paragraph. */
  summary: string
}

/** An article with the Markdown below its title. */
export interface HelpArticle extends HelpArticleInfo {
  body: string
}

const TOPIC = /^[a-z0-9]+(-[a-z0-9]+)*$/
const KEYS = ['icon', 'summary']
// A semantic icon name, as src/icons.ts exports them: GoalIcon, HelpIcon, ...
const ICON = /^[A-Z][A-Za-z0-9]*Icon$/
const TITLE = /^#[ \t]+(.+?)[ \t]*(?:\n|$)/

/**
 * Markdown's inline syntax taken out of a paragraph, for a preview that
 * shows it as plain text: links keep their text, emphasis and code lose
 * their marks, lines are joined.
 */
export function plainText(markdown: string): string {
  return markdown
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/(\*|_)(.+?)\1/g, '$2')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/(^|[^!])!(?=[\p{L}\p{N}])/gu, '$1')
    .replace(/!!/g, '!')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Reads one article's file, throwing an error that names the file and what
 * is wrong with it.
 */
export function parseHelpArticle(topic: string, source: string): HelpArticle {
  const fail = (message: string): never => {
    throw new Error(`help/${topic}.md: ${message}`)
  }
  if (!TOPIC.test(topic))
    fail(
      i18next.t(
        'shared.theFileNameMustBeLowercaseWordsJoinedBy',
        'the file name must be lower-case words joined by hyphens',
      ),
    )
  let parsed: FrontMatter
  try {
    parsed = parseFrontMatter(source, KEYS)
  } catch (error) {
    return fail((error as Error).message)
  }
  const { fields } = parsed

  const icon =
    fields.get('shared.icon') ?? fail(i18next.t('shared.iconIsMissing', '"icon" is missing'))
  if (!ICON.test(icon))
    fail(
      i18next.t(
        'shared.iconMustNameAnExportOfSrciconstsSuchAs',
        '"icon" must name an export of src/icons.ts, such as GoalIcon',
      ),
    )

  const text = parsed.body.trimStart()
  const heading =
    TITLE.exec(text) ??
    fail(
      i18next.t(
        'shared.theFrontMatterMustBeFollowedByATitleLine',
        'the front matter must be followed by a "# Title" line',
      ),
    )
  const title = heading[1]
  const body = text.slice(heading[0].length).trim()

  let summary = fields.get('summary')
  if (summary === undefined) {
    const paragraph = body.split(/\n\s*\n/)[0] ?? ''
    if (paragraph === '' || /^(#|-|\*|>|\d+\.|```|\||\$\$)/.test(paragraph))
      fail(
        i18next.t(
          'shared.theArticleMustStartWithAParagraphOrGiveA',
          'the article must start with a paragraph, or give a "summary"',
        ),
      )
    summary = plainText(paragraph)
  } else if (summary === '') fail(i18next.t('shared.summaryIsEmpty', '"summary" is empty'))
  else if (/[$`<>]|\*\*|\]\(/.test(summary))
    fail(
      i18next.t(
        'shared.summaryIsPlainTextNoMarkdownOrHtml',
        '"summary" is plain text: no Markdown or HTML',
      ),
    )

  return { topic, title, icon, summary: summary!, body }
}
