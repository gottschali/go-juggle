import { DEFAULT_FORCE_CONFIG, type ForceConfig } from './ForceConfig'
import i18next from 'i18next'

export interface ForcePreset {
  id: string
  label: string
  config: ForceConfig
}

export const FORCE_PRESETS: ForcePreset[] = [
  {
    id: 'tight',
    get label() {
      return i18next.t('stateGraph.tight', 'Tight')
    },
    config: {
      linkDistance: 70,
      linkStrength: 1,
      chargeStrength: -250,
      collisionRadius: 30,
      centerStrength: 0.08,
      alphaDecay: 0.03,
      velocityDecay: 0.45,
    },
  },
  {
    id: 'readable',
    get label() {
      return i18next.t('stateGraph.readable', 'Readable')
    },
    config: DEFAULT_FORCE_CONFIG,
  },
  {
    id: 'airy',
    get label() {
      return i18next.t('stateGraph.airy', 'Airy')
    },
    config: {
      linkDistance: 180,
      linkStrength: 0.6,
      chargeStrength: -800,
      collisionRadius: 60,
      centerStrength: 0.02,
      alphaDecay: 0.02,
      velocityDecay: 0.35,
    },
  },
]
