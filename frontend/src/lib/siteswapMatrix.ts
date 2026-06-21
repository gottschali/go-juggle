// Pure logic for the "Pick a Pattern" siteswap matrix (Martin Probert's
// procedure, see references/pick-a-pattern.png §2.6.3). This is intentionally
// free of React/DOM so it can be unit tested in isolation.
//
// A p×p matrix is laid out as `matrix[row][col]`. The player highlights exactly
// one cell per row AND per column (a permutation); reading the highlighted cells
// across the columns yields a b-ball juggling sequence of period p.

import { throwToChar } from './siteswapStateGraph'
export { throwToChar }

export type MatrixMode = "pattern" | "permutation";

/** Display/interaction state of a single cell. */
export const EMPTY = 0;
export const SELECTED = 1;
export const BLOCKED = 2;
export type CellState = typeof EMPTY | typeof SELECTED | typeof BLOCKED;

/**
 * Selection of highlighted cells, indexed by column. `selection[col]` is the
 * highlighted row for that column, or `null` if the column has no pick yet.
 * One value per column plus the "no repeated row" rule guarantees a permutation.
 */
export type Selection = (number | null)[];

const sizeOf = (period: number) =>
  Number.isInteger(period) && period > 0 ? period : 0;

/** Empty selection for a `period`×`period` matrix. */
export function createSelection(period: number): Selection {
  return Array.from({ length: sizeOf(period) }, () => null);
}

/**
 * Cell values for the matrix.
 * - pattern mode: `balls - col + row` — the raw throw heights (Probert's grid).
 * - permutation mode: `(balls + row - 1) mod period` — the permutation-test
 *   reduction, which is always in `[0, period)`.
 */
export function buildMatrix(
  period: number,
  balls: number,
  mode: MatrixMode,
): number[][] {
  const size = sizeOf(period);
  const safeBalls = Number.isInteger(balls) ? balls : 0;
  return Array.from({ length: size }, (_, row) =>
    Array.from({ length: size }, (_, col) =>
      mode === "permutation"
        ? ((safeBalls + row - 1) % size + size) % size
        : safeBalls - col + row,
    ),
  );
}

/**
 * Whether a cell with the given value may be highlighted. Probert only allows
 * highlighting nonnegative entries; permutation values are always nonnegative.
 */
export function isSelectable(value: number): boolean {
  return Number.isFinite(value) && value >= 0;
}

/** Derive a cell's state from the current selection. */
export function cellStateAt(
  selection: Selection,
  row: number,
  col: number,
): CellState {
  if (selection[col] === row) return SELECTED;
  // The column already has a pick, or the row is used by another column.
  if (selection[col] !== null) return BLOCKED;
  if (selection.includes(row)) return BLOCKED;
  return EMPTY;
}

/**
 * Toggle the cell at (row, col): highlight an empty cell, clear a highlighted
 * one, and ignore clicks on blocked cells. Returns a new selection (immutable).
 */
export function toggleCell(
  selection: Selection,
  row: number,
  col: number,
): Selection {
  const state = cellStateAt(selection, row, col);
  if (state === BLOCKED) return selection;
  const next = selection.slice();
  next[col] = state === SELECTED ? null : row;
  return next;
}

/** True once every column has a highlighted cell. */
export function isComplete(selection: Selection): boolean {
  return selection.length > 0 && selection.every((row) => row !== null);
}

/** Highlighted throw value per column (or null where unselected). */
export function selectedThrows(
  selection: Selection,
  matrix: number[][],
): (number | null)[] {
  return selection.map((row, col) => (row === null ? null : matrix[row][col]));
}

/**
 * Assemble the selected cells into a siteswap string, or `null` while the
 * selection is incomplete or contains an invalid (negative) throw.
 */
export function formatSiteswap(
  selection: Selection,
  matrix: number[][],
): string | null {
  if (!isComplete(selection)) return null;
  const throws = selectedThrows(selection, matrix);
  if (throws.some((value) => value === null || value < 0)) return null;
  return throws.map((value) => throwToChar(value as number)).join("");
}

/**
 * A throw value as it may appear in API responses: a plain height number,
 * a pre-formatted string, or a structured object carrying the height.
 */
export type ThrowValue = number | string | { height?: number }

/** Convert a single ThrowValue to its siteswap character representation. */
export function formatThrowValue(value: ThrowValue): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" && Number.isFinite(value)) return throwToChar(value);
  if (typeof value === "object" && value && typeof value.height === "number") {
    return formatThrowValue(value.height);
  }
  return "";
}

/** Convert an array of ThrowValues to a concatenated siteswap string. */
export function formatThrows(throws?: ThrowValue[]): string {
  if (!throws?.length) return "";
  return throws.map(formatThrowValue).join("");
}
