import { Anchor, Breadcrumbs, Container, Stack } from '@mantine/core'
import { useMemo } from 'react'
import { Link, useParams } from 'react-router-dom'
import account from '../content/help/account.md?raw'
import constraints from '../content/help/constraints.md?raw'
import goals from '../content/help/goals.md?raw'
import index from '../content/help/index.md?raw'
import install from '../content/help/install.md?raw'
import lists from '../content/help/lists.md?raw'
import plans from '../content/help/plans.md?raw'
import practice from '../content/help/practice.md?raw'
import prechac from '../content/help/prechac.md?raw'
import pyramid from '../content/help/pyramid.md?raw'
import tags from '../content/help/tags.md?raw'
import tricks from '../content/help/tricks.md?raw'
import { FeedbackSection } from '../components/FeedbackForm'
import { HelpArticleHeader } from '../components/HelpArticleHeader'
import { MarkdownContent } from '../components/MarkdownContent'
import { parseHelpArticle } from '../lib/helpArticle'
import { useTranslation } from 'react-i18next'

/**
 * The help articles, written in Markdown under src/content/help: what the
 * app's concepts are and what they are for. The index links them all, and
 * `helpHref` (lib/routes) is how the rest of the app points at one. Each
 * opens with front matter naming its icon (lib/helpArticle), shown beside
 * its title.
 */
const articles = {
  index,
  account,
  constraints,
  goals,
  install,
  lists,
  plans,
  practice,
  prechac,
  pyramid,
  tags,
  tricks,
} as const

export type HelpTopic = Exclude<keyof typeof articles, 'index'>

/** One help article, or the index for no topic and for a topic that doesn't exist. */
export default function HelpPage() {
  const { t } = useTranslation()
  const { topic } = useParams<{ topic?: string }>()
  const known = topic && topic in articles && topic !== 'index' ? (topic as HelpTopic) : null
  const name = known ?? 'index'
  const { body } = useMemo(() => parseHelpArticle(name, articles[name]), [name])

  return (
    <Container size="sm" py="md">
      <Stack gap="sm">
        {known ? (
          <Breadcrumbs>
            <Anchor component={Link} to="/help" size="sm">
              {t('common.help')}
            </Anchor>
          </Breadcrumbs>
        ) : null}
        <HelpArticleHeader topic={name} />
        <MarkdownContent markdown={body} />
        {/* The index ends with a way to ask what the articles don't answer. */}
        {known ? null : <FeedbackSection />}
      </Stack>
    </Container>
  )
}
