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
