import { Anchor, List, Text } from '@mantine/core'

export interface Reference {
  id: string
  authors: string
  title: string
  venue: string
  url?: string
}

interface ReferenceListProps {
  items: Reference[]
}

/**
 * A generic citation/bibliography list. Takes citation data as props (nothing
 * paper-specific is hardcoded here), so it's reusable on any page that wants
 * to cite a source at the bottom.
 */
export function ReferenceList({ items }: ReferenceListProps) {
  if (items.length === 0) return null
  return (
    <div>
      <Text size="sm" fw={600} mb={4}>
        References
      </Text>
      <List size="sm" c="dimmed" spacing={4}>
        {items.map((item) => (
          <List.Item key={item.id}>
            {item.authors}, &ldquo;{item.title}&rdquo;, {item.venue}
            {item.url && (
              <>
                {' '}
                (
                <Anchor href={item.url} target="_blank" rel="noreferrer">
                  link
                </Anchor>
                )
              </>
            )}
          </List.Item>
        ))}
      </List>
    </div>
  )
}
