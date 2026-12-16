import { Anchor, List, Stack, Title } from '@mantine/core'
import { Link } from 'react-router-dom'
import { relatedLink } from '../../lib/blogRelated'
import { useTranslation } from 'react-i18next'

/**
 * The pages a post names to read next (its `related`), at its end: other
 * posts, help articles, terms, the app's pages and apps, by their titles.
 * Nothing for a post that names none, or none out yet.
 */
export function BlogRelated({ related }: { related: string[] }) {
  const { t } = useTranslation()
  // Two links to one page (app:generator and /apps/generator) show once.
  const links = related
    .flatMap((link) => relatedLink(link) ?? [])
    .filter((link, index, all) => all.findIndex((other) => other.to === link.to) === index)
  if (links.length === 0) return null
  return (
    <Stack gap="xs" component="section" aria-labelledby="blog-related" mt="lg">
      <Title order={2} size="h3" id="blog-related">
        {t('shared.related', 'Related')}
      </Title>
      <List>
        {links.map(({ to, label }) => (
          <List.Item key={to}>
            <Anchor component={Link} to={to}>
              {label}
            </Anchor>
          </List.Item>
        ))}
      </List>
    </Stack>
  )
}
