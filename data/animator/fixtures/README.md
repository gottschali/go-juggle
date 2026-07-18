# data/animator/fixtures: prior-art fixtures (M1)

Cross-validation inputs for the animator engine (ANIMATOR_WORKPLAN.md M1/M3).
Provenance and feature coverage are documented in docs/PRIOR_ART.md.

- `jml/`: 15 standalone JML pattern documents extracted from Juggling Lab's
  `patterns/*.jml` (GPL-2.0, github.com/jkboyce/jugglinglab). Each file's
  header comment names its source file and the JML feature it covers.
- `jif/`: passist's four JIF examples, copied verbatim from
  `static/api/examples/` (github.com/helbling/passist). Note `6x4.jif`
  contains trailing commas: reference JIF in the wild is not strict JSON.

Regenerate with `node data/animator/fixtures/extract-jml-fixtures.mjs` (expects the shallow
clones under `references/repos/`).
