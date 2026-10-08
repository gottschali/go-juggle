import { DefaultListIcon, listIcons } from '../icons'

/** A list's icon, falling back to a plain bullet list for none or an unknown name. */
export function ListIcon({ name, size = 18 }: { name: string | null | undefined; size?: number }) {
  const Component = (name && listIcons[name]) || DefaultListIcon
  return <Component size={size} />
}
