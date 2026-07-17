export const HEIGHT_INCLUDE = "include" as const;
export const HEIGHT_EXCLUDE = "exclude" as const;
export const HEIGHT_MUST = "must" as const;

export type HeightState =
  | typeof HEIGHT_INCLUDE
  | typeof HEIGHT_EXCLUDE
  | typeof HEIGHT_MUST;

/** Heights currently in the given chip state, sorted ascending. */
export const heightsForState = (
  states: Record<number, HeightState>,
  target: HeightState,
): number[] =>
  Object.entries(states)
    .filter(([, s]) => s === target)
    .map(([h]) => Number(h))
    .sort((a, b) => a - b);

/** Splits the per-height chip states into the comma lists the API expects. */
export function heightStatesToParams(states: Record<number, HeightState>): {
  excludeHeights: string;
  mustHeights: string;
} {
  return {
    excludeHeights: heightsForState(states, HEIGHT_EXCLUDE).join(","),
    mustHeights: heightsForState(states, HEIGHT_MUST).join(","),
  };
}

/** Reassembles per-height chip states from the API's comma lists. */
export function paramsToHeightStates(
  excludeHeights: string,
  mustHeights: string,
): Record<number, HeightState> {
  const states: Record<number, HeightState> = {};
  for (const part of excludeHeights.split(",")) {
    if (part === "") continue;
    const h = Number(part);
    if (Number.isFinite(h)) states[h] = HEIGHT_EXCLUDE;
  }
  for (const part of mustHeights.split(",")) {
    if (part === "") continue;
    const h = Number(part);
    if (Number.isFinite(h)) states[h] = HEIGHT_MUST;
  }
  return states;
}
