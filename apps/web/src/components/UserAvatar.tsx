import { Avatar, type MantineSize } from '@mantine/core'
import { derivedColor } from '../lib/tagColor'

export interface UserAvatarProps {
  /** The account's username: it picks the color, so a person keeps theirs everywhere. */
  username: string
  /** The name the initials come from; the username when there is none. */
  name?: string
  size?: MantineSize | number
}

/** Up to two initials: of the first and last word, or a single name's first letter. */
function initials(name: string): string {
  const words = name.split(/[\s._-]+/).filter(Boolean)
  if (words.length === 0) return '?'
  const first = [...words[0]][0]
  const last = words.length > 1 ? [...words[words.length - 1]][0] : ''
  return (first + last).toUpperCase()
}

/**
 * A person's profile icon: their initials on a color derived from their
 * username. Accounts have no picture, so this is the picture. Decorative
 * beside a name, so it is hidden from screen readers; give the name in
 * text next to it.
 */
export function UserAvatar({ username, name, size = 'sm' }: UserAvatarProps) {
  return (
    <Avatar size={size} color={derivedColor(username.toLowerCase())} aria-hidden>
      {initials(name ?? username)}
    </Avatar>
  )
}
