import { createElement } from 'react'
import type { Icon } from '../icons'
import { drawnIcon } from './drawnIcon'
import { SpinDrawing } from './SpinIcons'

const cache = new Map<string, Icon>()

/**
 * The icon of a prop type's named spin (SpinIcons.tsx): `spinIcon('club',
 * 'helicopter')`, its arrow turned for a reverse spin. A spin of no name
 * (null) gets a turn round an axis. The same spin gets the same component.
 */
export function spinIcon(type: string, name: string | null, reverse = false): Icon {
  const spin = name === null ? null : `${type}.${name}`
  const key = `${spin}${reverse ? ':r' : ''}`
  let icon = cache.get(key)
  if (!icon) {
    icon = drawnIcon('SpinIcon', (color) => createElement(SpinDrawing, { spin, reverse, color }))
    cache.set(key, icon)
  }
  return icon
}
