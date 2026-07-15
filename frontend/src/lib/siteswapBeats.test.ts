import { describe, expect, it } from "vitest";
import { heightToFrequency, parsePattern } from "./siteswapBeats";

// parsePattern runs in the Go WASM module (built by `make wasm`), so these
// expectations double as a parity suite against the behavior the trainer
// originally observed with the universal-siteswap library.

const texts = async (pattern: string, juggler = 0) =>
  (await parsePattern(pattern)).jugglers[juggler]?.tokens.map((t) => t.text);

describe("parsePattern", () => {
  it("splits a vanilla pattern into one token per throw", async () => {
    const result = await parsePattern("531");
    expect(result.valid).toBe(true);
    expect(result.period).toBe(3);
    expect(result.jugglers).toHaveLength(1);
    expect(await texts("531")).toEqual(["5", "3", "1"]);
  });

  it("renders a multiplex beat as a single bracketed token", async () => {
    expect(await texts("[43]23")).toEqual(["[43]", "2", "3"]);
  });

  it("renders a sync beat as a single parenthesised token followed by a rest", async () => {
    const result = await parsePattern("(4,4)");
    expect(result.valid).toBe(true);
    expect(result.jugglers[0].tokens.map((t) => t.text)).toEqual(["(4,4)", ""]);
    expect(result.jugglers[0].tokens.map((t) => t.isRest)).toEqual([
      false,
      true,
    ]);
  });

  it("uses extended characters for throws above 9", async () => {
    expect(await texts("b97")).toEqual(["b", "9", "7"]);
  });

  it("captures the numeric throw heights for each beat", async () => {
    const tokens = (await parsePattern("[43]23")).jugglers[0].tokens;
    expect(tokens[0].heights).toEqual([4, 3]);
    expect(tokens[1].heights).toEqual([2]);
    const rest = (await parsePattern("(4,4)")).jugglers[0].tokens[1];
    expect(rest.heights).toEqual([]);
  });

  it("returns one juggler per hand for a passing pattern", async () => {
    const result = await parsePattern("<3p|3p>");
    expect(result.valid).toBe(true);
    expect(result.jugglers).toHaveLength(2);
    expect(result.jugglers[0].tokens.map((t) => t.text)).toEqual(["3p"]);
    expect(result.jugglers[1].tokens.map((t) => t.text)).toEqual(["3p"]);
  });

  it("repeats an asterisk pattern with hands swapped", async () => {
    const result = await parsePattern("(6x,4)*");
    expect(result.valid).toBe(true);
    expect(result.period).toBe(4);
    expect(result.jugglers[0].tokens.map((t) => t.text)).toEqual([
      "(6x,4)",
      "",
      "(4,6x)",
      "",
    ]);
  });

  it("marks semantically invalid patterns as invalid with an error", async () => {
    const result = await parsePattern("[43]2");
    expect(result.valid).toBe(false);
    expect(result.error).toBeTruthy();
    expect(result.jugglers).toEqual([]);
  });

  it("treats unparseable input as invalid without throwing", async () => {
    expect((await parsePattern("!!!")).valid).toBe(false);
    const empty = await parsePattern("   ");
    expect(empty.valid).toBe(false);
    expect(empty.error).toBeTruthy();
  });
});

describe("heightToFrequency", () => {
  it("returns 0 (silent) for a rest", () => {
    expect(heightToFrequency(0)).toBe(0);
  });

  it("is strictly increasing in throw height", () => {
    for (let h = 1; h < 12; h++) {
      expect(heightToFrequency(h + 1)).toBeGreaterThan(heightToFrequency(h));
    }
  });

  it("maps distinct heights to distinct positive frequencies", () => {
    const freqs = [1, 3, 5, 7, 9].map(heightToFrequency);
    expect(new Set(freqs).size).toBe(freqs.length);
    freqs.forEach((f) => expect(f).toBeGreaterThan(0));
  });
});
