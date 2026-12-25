# ADR 0007: Throw height limits

Accepted · 2026-11-08 · #144

Adjacent throws use one character through `o` (24). Reserve `p` and `x`
for passes and crosses. Allow multiple digits at explicit boundaries.
Thus `25,` is one throw and `25` is two.

Input stops at 999 because state storage grows with height. Compiled
rhythms can exceed that limit. Above 63, switch from the vanilla bitmask
to the general model. Search stops at 24 to bound the search space.
