import { Avatar, type MantineSize } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import { profileQueries } from '../api/profile'
import { accountName, builtInIcon, isGoJuggle } from '../lib/accounts'
import { derivedColor } from '../lib/tagColor'

export interface UserAvatarProps {
  /** The account's username: it picks the color, so a person keeps theirs everywhere. */
  username: string
  /** The name the initials come from; the username when there is none. */
  name?: string
  /** The profile's picture, when it has one the viewer may see. */
  src?: string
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
 * A person's profile icon: their profile picture, or else (none set, a
 * private profile, or the picture failing to load) their initials on a
 * color derived from their username. The same person looks the same in a
 * byline, on a list they shared, in the header and on their profile.
 * Decorative beside a name, so it is hidden from screen readers; give the
 * name in text next to it.
 */
export function UserAvatar({ username, name, src, size = 'sm' }: UserAvatarProps) {
  return (
    <Avatar
      size={size}
      src={src || undefined}
      imageProps={{ referrerPolicy: 'no-referrer' }}
      color={derivedColor(username.toLowerCase())}
      aria-hidden
    >
      {initials(name ?? username)}
    </Avatar>
  )
}

const logoUrl = `${import.meta.env.BASE_URL}favicon.svg`

/**
 * An account's profile icon, the app's own accounts included: Go Juggle's
 * is the app's logo, a credited site's the picture chosen for it.
 */
export function AccountAvatar({
  username,
  builtIn,
  src,
  size = 'sm',
}: {
  username: string
  builtIn: boolean
  src?: string
  size?: MantineSize | number
}) {
  if (isGoJuggle(username, builtIn)) {
    return <Avatar size={size} src={logoUrl} radius="sm" aria-hidden />
  }
  const icon = builtInIcon(username, builtIn)
  return (
    <UserAvatar
      username={username}
      name={accountName(username, builtIn)}
      src={icon ?? src}
      size={size}
    />
  )
}

/**
 * The signed-in user's own profile icon, with the picture from their
 * profile settings whether or not the profile is public: for the header
 * and the top of their profile page. Use UserAvatar for anyone else.
 */
export function OwnAvatar({ username, size }: { username: string; size?: MantineSize | number }) {
  const settings = useQuery(profileQueries.settings())
  return <UserAvatar username={username} src={settings.data?.pictureUrl} size={size} />
}
