import { describe, expect, it } from "vitest";
import {
  BLOCKED,
  EMPTY,
  SELECTED,
  buildMatrix,
  cellStateAt,
  createSelection,
  formatSiteswap,
  isComplete,
  isSelectable,
  throwToChar,
  toggleCell,
  type Selection,
} from "./siteswapMatrix";

describe("createSelection", () => {
  it("creates an all-null selection sized to the period", () => {
    expect(createSelection(3)).toEqual([null, null, null]);
  });

  it("returns an empty selection for non-positive or non-integer periods", () => {
    expect(createSelection(0)).toEqual([]);
    expect(createSelection(-2)).toEqual([]);
    expect(createSelection(NaN)).toEqual([]);
  });
});

describe("buildMatrix", () => {
  it("uses Probert's pattern mapping balls - col + row", () => {
    // 3-ball, period-5 example from references/pick-a-pattern.png.
    const matrix = buildMatrix(5, 3, "pattern");
    expect(matrix).toHaveLength(5);
    expect(matrix[0][0]).toBe(3); // main diagonal = balls
    expect(matrix[0][4]).toBe(-1); // 3 - 4 + 0
    expect(matrix[4][0]).toBe(7); // 3 - 0 + 4
  });

  it("reduces modulo the period in permutation mode and stays nonnegative", () => {
    const matrix = buildMatrix(5, 3, "permutation");
    // (3 + row - 1) mod 5
    expect(matrix.map((r) => r[0])).toEqual([2, 3, 4, 0, 1]);
    // Even with 0 balls the values are never negative.
    expect(buildMatrix(3, 0, "permutation")[0][0]).toBe(2);
    expect(matrix.flat().every((v) => v >= 0)).toBe(true);
  });
});

describe("isSelectable", () => {
  it("rejects negative or non-finite values", () => {
    expect(isSelectable(0)).toBe(true);
    expect(isSelectable(7)).toBe(true);
    expect(isSelectable(-1)).toBe(false);
    expect(isSelectable(NaN)).toBe(false);
  });
});

describe("cellStateAt / toggleCell", () => {
  it("highlights an empty cell and blocks its row and column", () => {
    const selection = toggleCell(createSelection(3), 0, 0);
    expect(cellStateAt(selection, 0, 0)).toBe(SELECTED);
    // same column, different row -> blocked
    expect(cellStateAt(selection, 1, 0)).toBe(BLOCKED);
    // same row, different column -> blocked
    expect(cellStateAt(selection, 0, 1)).toBe(BLOCKED);
    // unrelated cell stays selectable
    expect(cellStateAt(selection, 1, 1)).toBe(EMPTY);
  });

  it("does not unblock unrelated cells when toggling (issue snippet bug)", () => {
    let selection = createSelection(3);
    selection = toggleCell(selection, 0, 0); // pick (0,0)
    selection = toggleCell(selection, 1, 1); // pick (1,1)
    // (0,1) is blocked because column 1 is taken by (1,1).
    expect(cellStateAt(selection, 0, 1)).toBe(BLOCKED);
    selection = toggleCell(selection, 0, 0); // deselect (0,0)
    // (0,1) must remain blocked — column 1 is still taken.
    expect(cellStateAt(selection, 0, 1)).toBe(BLOCKED);
    expect(cellStateAt(selection, 0, 0)).toBe(EMPTY);
  });

  it("clears a selected cell and ignores clicks on blocked cells", () => {
    let selection = toggleCell(createSelection(3), 1, 1);
    const blocked = toggleCell(selection, 1, 0); // (1,0) blocked by row 1
    expect(blocked).toBe(selection); // unchanged reference
    selection = toggleCell(selection, 1, 1); // deselect
    expect(selection).toEqual([null, null, null]);
  });
});

describe("isComplete / formatSiteswap", () => {
  const matrix = buildMatrix(3, 3, "pattern");

  it("is incomplete until every column is picked", () => {
    const partial: Selection = [2, null, 0];
    expect(isComplete(partial)).toBe(false);
    expect(formatSiteswap(partial, matrix)).toBeNull();
  });

  it("assembles the picked cells into a siteswap", () => {
    // column->row picks giving heights [5,3,1].
    const selection: Selection = [2, 1, 0];
    expect(isComplete(selection)).toBe(true);
    expect(formatSiteswap(selection, matrix)).toBe("531");
  });

  it("returns null when a picked cell is negative", () => {
    const patternMatrix = buildMatrix(2, 0, "pattern"); // contains -1
    const selection: Selection = [1, 0];
    expect(formatSiteswap(selection, patternMatrix)).toBeNull();
  });
});

describe("throwToChar", () => {
  it("uses digits then letters for throws of 10 and above", () => {
    expect(throwToChar(0)).toBe("0");
    expect(throwToChar(9)).toBe("9");
    expect(throwToChar(10)).toBe("a");
    expect(throwToChar(35)).toBe("z");
    expect(throwToChar(-1)).toBe("");
  });

  it("renders a ≥10 throw inside an assembled siteswap", () => {
    const matrix = buildMatrix(1, 10, "pattern"); // [[10]]
    expect(formatSiteswap([0], matrix)).toBe("a");
  });
});
