import { Anchor, Group, Stack, Text } from '@mantine/core'
import { Link } from 'react-router-dom'
import { LoveIcon } from '../icons'

const pages = [
  { to: '/about', label: 'About' },
  { to: '/privacy', label: 'Privacy' },
  { to: '/changelog', label: 'Changelog' },
]

/** The static pages, and who made this, at the bottom of the navigation. */
export function SidebarFooter({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <Stack gap={2} px="xs" pb={4}>
      <Group gap="xs">
        {pages.map((p) => (
          <Anchor key={p.to} component={Link} to={p.to} size="xs" c="dimmed" onClick={onNavigate}>
            {p.label}
          </Anchor>
        ))}
      </Group>
      <Text size="xs" c="dimmed">
        Made with <LoveIcon size={11} weight="fill" aria-label="love" style={{ verticalAlign: 'middle' }} /> by{' '}
        <Anchor href="https://github.com/gottschali" target="_blank" rel="noreferrer" size="xs" c="dimmed" underline="hover">
          @gottschali
        </Anchor>
      </Text>
    </Stack>
  )
}
