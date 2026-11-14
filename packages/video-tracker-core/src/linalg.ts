// Dense matrices small enough (7x7 at most) that plain arrays beat any
// library: the tracker multiplies a few of them per ball per frame.

export type Mat = number[][]
export type Vec = number[]

export const zeros = (rows: number, cols: number): Mat =>
  Array.from({ length: rows }, () => new Array<number>(cols).fill(0))

export const identity = (n: number): Mat => {
  const m = zeros(n, n)
  for (let i = 0; i < n; i++) m[i][i] = 1
  return m
}

export const transpose = (a: Mat): Mat => a[0].map((_, j) => a.map((row) => row[j]))

export function mul(a: Mat, b: Mat): Mat {
  const out = zeros(a.length, b[0].length)
  for (let i = 0; i < a.length; i++) {
    for (let k = 0; k < b.length; k++) {
      const aik = a[i][k]
      if (aik === 0) continue
      for (let j = 0; j < b[0].length; j++) out[i][j] += aik * b[k][j]
    }
  }
  return out
}

export const mulVec = (a: Mat, v: Vec): Vec =>
  a.map((row) => row.reduce((sum, x, j) => sum + x * v[j], 0))

export const add = (a: Mat, b: Mat): Mat => a.map((row, i) => row.map((x, j) => x + b[i][j]))

export const subVec = (a: Vec, b: Vec): Vec => a.map((x, i) => x - b[i])

/** Averages a matrix with its transpose, undoing the drift of repeated updates. */
export const symmetrize = (a: Mat): Mat => a.map((row, i) => row.map((x, j) => (x + a[j][i]) / 2))

/**
 * Inverse and log-determinant of a small positive definite matrix, by
 * Gauss-Jordan elimination with partial pivoting.
 */
export function invert(a: Mat): { inv: Mat; logDet: number } {
  const n = a.length
  const eye = identity(n)
  const m = a.map((row, i) => [...row, ...eye[i]])
  let logDet = 0
  for (let col = 0; col < n; col++) {
    let pivot = col
    for (let r = col + 1; r < n; r++) if (Math.abs(m[r][col]) > Math.abs(m[pivot][col])) pivot = r
    const swap = m[col]
    m[col] = m[pivot]
    m[pivot] = swap
    const p = m[col][col]
    if (Math.abs(p) < 1e-300) throw new Error('singular matrix')
    logDet += Math.log(Math.abs(p))
    for (let j = 0; j < 2 * n; j++) m[col][j] /= p
    for (let r = 0; r < n; r++) {
      if (r === col) continue
      const f = m[r][col]
      if (f === 0) continue
      for (let j = 0; j < 2 * n; j++) m[r][j] -= f * m[col][j]
    }
  }
  return { inv: m.map((row) => row.slice(n)), logDet }
}

/** Least squares solution of an overdetermined system, through the normal equations. */
export function leastSquares(rows: Mat, rhs: Vec): Vec {
  const at = transpose(rows)
  const { inv } = invert(mul(at, rows))
  return mulVec(inv, mulVec(at, rhs))
}
