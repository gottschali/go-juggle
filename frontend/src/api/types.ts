export interface SiteswapInfo {
  notation: string
  valid: boolean
  error?: string
  props?: number
  jugglers?: number
  period?: number
  max_height?: number
  is_prime?: boolean
  is_excited?: boolean
  normalized?: string
  states?: string[]
  composition?: string[]
  orbits?: string[]
  difficulty?: number
  multiplex?: number
}

export interface DiagramResult {
  diagram: string
  props: number
  height: number
}

export interface GeneratedSiteswap {
  notation: string
  entry?: Array<number | string>
  exit?: Array<number | string>
  props?: number
  is_prime?: boolean
  is_excited?: boolean
}

export interface GenerateResult {
  count: number
  siteswaps: GeneratedSiteswap[]
  exclude_heights?: string
}
