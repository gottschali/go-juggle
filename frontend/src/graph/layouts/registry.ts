import { circleLayout } from './circle'
import { concentricLayout } from './concentric'
import { forceLayout } from './force'
import type { Layout, LayoutId } from './types'

export const LAYOUTS: Record<LayoutId, Layout> = {
  force: forceLayout,
  circle: circleLayout,
  concentric: concentricLayout,
}

export const LAYOUT_OPTIONS: { value: LayoutId; label: string }[] = [
  { value: 'force', label: 'Force' },
  { value: 'circle', label: 'Circle' },
  { value: 'concentric', label: 'Concentric' },
]

export function getLayout(id: LayoutId): Layout {
  return LAYOUTS[id]
}
