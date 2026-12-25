# ADR 0013: Adding a notation

Proposed · 2026-12-18 · #480

Choose an unambiguous marker and compile to the shared pattern model.
Test that existing inputs retain their meaning and equivalent spellings
share a [canonical key](0012-several-notations-one-pattern.md).
Update the input, keypad, glossary and examples. Check CLI, API and MCP.

For example, juggler rows `3B 3 3 | 3A 3 3` give `<3p33|3p33>`.
A plain `p` passes to the next juggler and `pC` names C. Prefer orders
with fewer named catchers. Above six jugglers, compare only cyclic orders
to avoid factorial growth. Other permutations can then yield distinct keys.
