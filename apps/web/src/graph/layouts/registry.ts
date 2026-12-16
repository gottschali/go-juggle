import { capitalizeFirst } from '../../lib/translationText'
import { circleLayout } from './circle'
import { concentricLayout } from './concentric'
import { forceLayout } from './force'
import type { Layout, LayoutId } from './types'
import i18next from 'i18next'

export const LAYOUTS: Record<LayoutId, Layout> = {
  force: forceLayout,
  circle: circleLayout,
  concentric: concentricLayout,
}

export const LAYOUT_OPTIONS: { value: LayoutId; label: string }[] = [
  {
    value: 'force',
    get label() {
      return i18next.t('stateGraph.force', 'Force')
    },
  },
  {
    value: 'circle',
    get label() {
      return capitalizeFirst(i18next.t('shared.circle', 'Circle'))
    },
  },
  {
    value: 'concentric',
    get label() {
      return i18next.t('stateGraph.concentric', 'Concentric')
    },
  },
]

export function getLayout(id: LayoutId): Layout {
  return LAYOUTS[id]
}
