import {
  Anchor,
  Breadcrumbs,
  Container,
  Group,
  Loader,
  Stack,
  Text,
  ThemeIcon,
  Title,
} from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import { Link, useParams } from 'react-router-dom'
import { MarkdownContent } from '../components/MarkdownContent'
import { glossaryTerm } from '../lib/glossary'
import { glossaryQueries } from '../lib/glossaryArticles'
import { renderMath } from '../lib/math'
import { helpHref, lexiconHref } from '../lib/routes'
import NotFoundPage from './NotFoundPage'
import { useTranslation } from 'react-i18next'

/**
 * One glossary term: its definition, then its article if it has one, with
 * math typeset. The Lexicon lists them all; the tooltips on the term link
 * here.
 */
export default function GlossaryTermPage() {
  const { t } = useTranslation()
  const { term: id = '' } = useParams<{ term: string }>()
  const term = glossaryTerm(id)
  const entry = useQuery({ ...glossaryQueries.entry(id), enabled: Boolean(term?.hasMore) })

  if (!term) return <NotFoundPage />

  return (
    <Container size="sm" py="md">
      <Stack gap="sm">
        <Breadcrumbs>
          <Anchor component={Link} to={helpHref()} size="sm">
            {t('shared.help', 'Help')}
          </Anchor>
          <Anchor component={Link} to={lexiconHref} size="sm">
            {t('glossary.lexicon', 'Lexicon')}
          </Anchor>
        </Breadcrumbs>
        <Group gap="md" wrap="nowrap" align="center">
          {term.icon ? (
            <ThemeIcon size={56} radius="xl" variant="light" aria-hidden>
              <term.icon size={32} />
            </ThemeIcon>
          ) : null}
          <Title order={1}>{term.title}</Title>
        </Group>
        <Text size="lg">{term.short}</Text>
        {term.aliases.length > 0 ? (
          <Text size="sm" c="dimmed">
            {t('glossary.alsoAliases', 'Also: {{aliases}}', { aliases: term.aliases.join(', ') })}
          </Text>
        ) : null}
        {entry.isLoading ? <Loader /> : null}
        {entry.data?.body ? (
          <MarkdownContent markdown={entry.data.body} ownTerm={id} math={renderMath} />
        ) : null}
      </Stack>
    </Container>
  )
}
