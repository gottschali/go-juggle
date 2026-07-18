export function orbitDecomposition(vals: number[]) {
  const n = vals.length
  const orbitOf = new Array(n).fill(-1)
  const cycles: number[][] = []
  for (let i = 0; i < n; i++) {
    if (orbitOf[i] !== -1 || vals[i] === 0) continue
    const cyc: number[] = []
    let j = i
    while (orbitOf[j] === -1) {
      orbitOf[j] = cycles.length
      cyc.push(j)
      j = (j + vals[j]) % n
    }
    cycles.push(cyc)
  }
  return { orbitOf, cycles }
}

export const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a)
export const lcm = (a: number, b: number) => (a / gcd(a, b)) * b
