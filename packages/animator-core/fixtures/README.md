# Prior-art fixtures

Inputs for cross-validating the animator engine against other animators.

- `jml/`: 15 standalone JML pattern documents extracted from Juggling Lab's
  `patterns/*.jml` (GPL-2.0, github.com/jkboyce/jugglinglab). Each file's
  header comment names its source file and the JML feature it covers.
  `src/pperm.test.ts` checks `orbitDecomposition` against their `pperm`
  symmetries.

The extractor also copies passist's four JIF examples
(`static/api/examples/`, github.com/helbling/passist) into
`@gojuggle/jif-io`'s `fixtures/jif/`, removing the trailing commas some of
them have, so the fixtures are strict JSON.

Regenerate both with `node packages/animator-core/fixtures/extract-jml-fixtures.mjs`
(expects shallow clones of both repos under `references/repos/`).
