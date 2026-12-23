import { useLocalStorage } from '@mantine/hooks'

/** The diagrams a pattern can be drawn as. */
export type DiagramKind = 'ladder' | 'causal'

type Remembered = Partial<Record<'passing' | 'solo', DiagramKind>>

/**
 * The diagram a pattern opens in, and a setter that remembers the choice in
 * this browser. Passing and solo patterns are remembered apart, so picking
 * the ladder for a passing pattern leaves solo ones as they were. Until a
 * choice is made, passing patterns open in the causal diagram, which passers
 * read, and the rest in the ladder.
 */
export function useDiagramKind(passing: boolean) {
  const [remembered, setRemembered] = useLocalStorage<Remembered>({
    key: 'diagram-kind',
    defaultValue: {},
    getInitialValueInEffect: false,
  })
  const group = passing ? 'passing' : 'solo'
  // a value cleared in another tab comes back empty
  const kind: DiagramKind = remembered?.[group] ?? (passing ? 'causal' : 'ladder')
  const setKind = (next: DiagramKind) => setRemembered((r) => ({ ...r, [group]: next }))
  return [kind, setKind] as const
}
