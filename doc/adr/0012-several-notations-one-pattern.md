# ADR 0012: Canonical pattern keys

Proposed · 2026-12-17 · #393, #458

Use one canonical string for database keys, URLs and API requests.
Reduce repetitions and compare whole-beat rotations, sync mirrors and
equivalent juggler orders. Choose the simplest notation that preserves
the [pattern](0004-one-pattern-model.md).

Prechac `4p 3` and `<34p|4p3>` both give `<4p3|34p>`. Juggler count
matters, so `4.5p 3 3` and solo `966` remain distinct.

Bump `SiteswapAnalysisVersion` when keys change so startup refreshes
stored analyses.
