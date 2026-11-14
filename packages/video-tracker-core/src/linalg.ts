// Dense matrices small enough (7x7 at most) that plain arrays beat any
// library: the tracker multiplies a few of them per ball per frame.

export type Mat = number[][]
export type Vec = number[]

export function zeros(rows: number, cols: number): Mat {
  // Plain loops: this runs several times per ball per frame, and the
  // callback forms of Array cost more than the arithmetic they wrap.
  const m = new Array<number[]>(rows)
  for (let i = 0; i < rows; i++) {
    const row = new Array<number>(cols)
    for (let j = 0; j < cols; j++) row[j] = 0
    m[i] = row
  }
  return m
}

export const identity = (n: number): Mat => {
  const m = zeros(n, n)
  for (let i = 0; i < n; i++) m[i][i] = 1
  return m
}

export const transpose = (a: Mat): Mat => a[0].map((_, j) => a.map((row) => row[j]))

export function mul(a: Mat, b: Mat): Mat {
  const cols = b[0].length
  const out = zeros(a.length, cols)
  for (let i = 0; i < a.length; i++) {
    const ai = a[i]
    const oi = out[i]
    for (let k = 0; k < b.length; k++) {
      const aik = ai[k]
      if (aik === 0) continue
      const bk = b[k]
      for (let j = 0; j < cols; j++) oi[j] += aik * bk[j]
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
  // The normal equations summed row by row, without building the transpose.
  const n = rows[0].length
  const ata = zeros(n, n)
  const atb = new Array<number>(n).fill(0)
  for (let k = 0; k < rows.length; k++) {
    const row = rows[k]
    for (let i = 0; i < n; i++) {
      const v = row[i]
      if (v === 0) continue
      atb[i] += v * rhs[k]
      const out = ata[i]
      for (let j = 0; j < n; j++) out[j] += v * row[j]
    }
  }
  return mulVec(invert(ata).inv, atb)
}
