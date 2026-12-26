import { DefaultListIcon } from '../icons'
import { listIcons } from '../iconSets'
import { isSingleGrapheme } from '../lib/text'

/**
 * The icon of a list or a practice routine: one of the app's icons by
 * name, or a single character or emoji shown as it is (what a project's
 * icon used to be). Falls back to a plain bullet list for none or an
 * unknown name.
 */
export function ListIcon({ name, size = 18 }: { name: string | null | undefined; size?: number }) {
  if (name && !listIcons[name] && isSingleGrapheme(name.trim())) {
    return (
      <span aria-hidden style={{ fontSize: size, lineHeight: 1 }}>
        {name.trim()}
      </span>
    )
  }
  const Component = (name && listIcons[name]) || DefaultListIcon
  return <Component size={size} />
}
