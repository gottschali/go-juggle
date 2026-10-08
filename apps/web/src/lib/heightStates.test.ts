import { describe, expect, it } from "vitest";
import {
  HEIGHT_EXCLUDE,
  HEIGHT_INCLUDE,
  HEIGHT_MUST,
  heightStatesToParams,
} from "./heightStates";

describe("heightStatesToParams", () => {
  it("splits exclude and must states into ascending comma lists", () => {
    const result = heightStatesToParams({
      0: HEIGHT_EXCLUDE,
      2: HEIGHT_EXCLUDE,
      5: HEIGHT_MUST,
      7: HEIGHT_MUST,
    });
    expect(result).toEqual({ excludeHeights: "0,2", mustHeights: "5,7" });
  });

  it("ignores include (default) heights and yields empty strings", () => {
    expect(heightStatesToParams({ 3: HEIGHT_INCLUDE })).toEqual({
      excludeHeights: "",
      mustHeights: "",
    });
    expect(heightStatesToParams({})).toEqual({
      excludeHeights: "",
      mustHeights: "",
    });
  });

  it("never places a height in both lists", () => {
    const { excludeHeights, mustHeights } = heightStatesToParams({
      4: HEIGHT_EXCLUDE,
      6: HEIGHT_MUST,
    });
    expect(excludeHeights.split(",")).not.toContain("6");
    expect(mustHeights.split(",")).not.toContain("4");
  });
});
