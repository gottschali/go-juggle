/**
 * Minimum cost assignment of rows to columns (the Hungarian algorithm, in
 * its O(n^3) potentials form). The matrix may be rectangular; the result
 * gives each row its column, or -1 for a row left over.
 */
export function assign(cost: number[][]): number[] {
  const rows = cost.length
  const cols = rows === 0 ? 0 : cost[0].length
  if (rows === 0 || cols === 0) return new Array<number>(rows).fill(-1)
  // The algorithm wants rows <= columns: transpose a tall matrix and map back.
  if (rows > cols) {
    const flipped = assign(cost[0].map((_, j) => cost.map((row) => row[j])))
    const out = new Array<number>(rows).fill(-1)
    flipped.forEach((row, col) => {
      if (row >= 0) out[row] = col
    })
    return out
  }
  const u = new Array<number>(rows + 1).fill(0)
  const v = new Array<number>(cols + 1).fill(0)
  const match = new Array<number>(cols + 1).fill(0)
  const way = new Array<number>(cols + 1).fill(0)
  for (let i = 1; i <= rows; i++) {
    match[0] = i
    let j0 = 0
    const minv = new Array<number>(cols + 1).fill(Infinity)
    const used = new Array<boolean>(cols + 1).fill(false)
    do {
      used[j0] = true
      const i0 = match[j0]
      let delta = Infinity
      let j1 = 0
      for (let j = 1; j <= cols; j++) {
        if (used[j]) continue
        const cur = cost[i0 - 1][j - 1] - u[i0] - v[j]
        if (cur < minv[j]) {
          minv[j] = cur
          way[j] = j0
        }
        if (minv[j] < delta) {
          delta = minv[j]
          j1 = j
        }
      }
      for (let j = 0; j <= cols; j++) {
        if (used[j]) {
          u[match[j]] += delta
          v[j] -= delta
        } else {
          minv[j] -= delta
        }
      }
      j0 = j1
    } while (match[j0] !== 0)
    do {
      const j1 = way[j0]
      match[j0] = match[j1]
      j0 = j1
    } while (j0 !== 0)
  }
  const out = new Array<number>(rows).fill(-1)
  for (let j = 1; j <= cols; j++) if (match[j] > 0) out[match[j] - 1] = j - 1
  return out
}
