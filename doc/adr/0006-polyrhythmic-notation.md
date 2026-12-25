# ADR 0006: Polyrhythmic notation

Proposed · 2026-11-08 · #144

In @don_kuehleon's notation, `({4,4,4},{6,6})` gives three throws on
one side and two on the other. Reduce the ratio to a:b, fast hand first.
Each cycle lasts 2a beats. Use b/gcd(b, 2) ticks per beat so both hands
land on an integer grid. Rotate by whole cycles to preserve alignment.

Only `x` changes hands. Keep heights exact. Accept a decimal such as
`5.3` only when a valid landing rounds to it. Write `5¹⁄₃`.
Retiming preserves the landing sequence and recalculates heights.
