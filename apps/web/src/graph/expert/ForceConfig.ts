export interface ForceConfig {
  linkDistance: number
  /** Multiplier applied on top of d3's adaptive per-node-degree default (1 = unchanged). */
  linkStrength: number
  chargeStrength: number
  collisionRadius: number
  centerStrength: number
  alphaDecay: number
  velocityDecay: number
}

/** Reproduces today's hardcoded force-simulation parameters exactly. */
export const DEFAULT_FORCE_CONFIG: ForceConfig = {
  linkDistance: 120,
  linkStrength: 1,
  chargeStrength: -500,
  collisionRadius: 50,
  centerStrength: 0.04,
  alphaDecay: 1 - Math.pow(0.001, 1 / 300), // d3-force's own built-in default
  velocityDecay: 0.4, // d3-force's own built-in default
}

const FORCE_CONFIG_KEYS: (keyof ForceConfig)[] = [
  'linkDistance',
  'linkStrength',
  'chargeStrength',
  'collisionRadius',
  'centerStrength',
  'alphaDecay',
  'velocityDecay',
]

/** Structural validity check - used when parsing persisted/untrusted config data. */
export function isValidForceConfig(value: unknown): value is ForceConfig {
  if (typeof value !== 'object' || value === null) return false
  const v = value as Record<string, unknown>
  return FORCE_CONFIG_KEYS.every((k) => typeof v[k] === 'number' && Number.isFinite(v[k]))
}
