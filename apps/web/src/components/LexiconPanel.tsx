import { Anchor, Card, Group, SimpleGrid, Stack, Text, TextInput } from '@mantine/core'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { SearchIcon } from '../icons'
import { glossaryTerms, searchGlossary } from '../lib/glossary'
import { glossaryHref } from '../lib/routes'
import { useTranslation } from 'react-i18next'

/**
 * The Lexicon mini app: every glossary term on a card with its one-line
 * definition, filtered by a search. The card's title opens the term's
 * page, where the longer articles are.
 */
export default function LexiconPanel() {
  const { t } = useTranslation()
  const [search, setSearch] = useState('')
  const terms = search.trim() === '' ? sortedTerms : searchGlossary(search)
  return (
    <Stack gap="md">
      <TextInput
        placeholder={t('ui.searchTerms', 'Search terms')}
        aria-label={t('ui.searchTerms', 'Search terms')}
        leftSection={<SearchIcon size={16} />}
        value={search}
        onChange={(event) => setSearch(event.currentTarget.value)}
        maw={360}
      />
      {terms.length === 0 ? (
        <Text c="dimmed">
          {t('ui.noTermMatchesSearch', 'No term matches “{{search}}”.', { search: search.trim() })}
        </Text>
      ) : (
        <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }}>
          {terms.map((term) => (
            <Card key={term.id} padding="md">
              <Stack gap={4}>
                <Group gap={6} wrap="nowrap">
                  {term.icon ? <term.icon size={18} aria-hidden /> : null}
                  <Anchor component={Link} to={glossaryHref(term.id)} fw={600}>
                    {term.title}
                  </Anchor>
                </Group>
                <Text size="sm">{term.short}</Text>
                {term.hasMore ? (
                  <Text size="xs" c="dimmed">
                    {t('ui.moreOnItsPage', 'More on its page')}
                  </Text>
                ) : null}
              </Stack>
            </Card>
          ))}
        </SimpleGrid>
      )}
    </Stack>
  )
}

const sortedTerms = [...glossaryTerms].sort((a, b) => a.title.localeCompare(b.title))
