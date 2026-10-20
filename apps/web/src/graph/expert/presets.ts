import { DEFAULT_FORCE_CONFIG, type ForceConfig } from './ForceConfig'

export interface ForcePreset {
  id: string
  label: string
  config: ForceConfig
}

export const FORCE_PRESETS: ForcePreset[] = [
  {
    id: 'tight',
    label: 'Tight',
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
    label: 'Readable',
    config: DEFAULT_FORCE_CONFIG,
  },
  {
    id: 'airy',
    label: 'Airy',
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
