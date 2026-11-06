# ADR 0005: TinyGo for the wasm module

- Status: accepted
- Date: 2026-11-06

## Context

Every siteswap computation in the browser runs in a wasm build of the library
(`cmd/wasm-siteswap`), which the Go toolchain made 7.13 MiB raw and 2.00 MiB
gzipped, the largest thing the app downloads.

An empty module from the Go toolchain is already 1.84 MiB raw and 0.55 MiB
gzipped, because it carries the Go runtime, and the library with `encoding/json`
is 1.06 MiB gzipped. `wasm-opt` saves another 5 to 7% of raw size and `GOWASM`
nothing, so no flag gets far below that.

## Decision

Build the module with TinyGo, `tinygo build -target=wasm -no-debug -opt=2
-stack-size=512KB`, at the version pinned in `scripts/tinygo.sh`. The server and the CLI stay on the Go
toolchain. The same source builds with both.

Measured with TinyGo 0.44 and Go 1.26, on a shared 2-core machine, in Chromium
156 and taking the best of repeated runs, before the 512 KB stack (which changes
no size, and searches not at all). A prime search here is 4 props, height 0-9,
period 9.

| Build                                  | Raw      | Gzip     | Startup | Prime search, first / warm |
| -------------------------------------- | -------- | -------- | ------- | -------------------------- |
| Go, importing all of `internal/service` | 7.13 MiB | 2.00 MiB | 210 ms | 1842 / 1621 ms             |
| Go, importing `internal/siteswapsvc`    | 4.83 MiB | 1.32 MiB | 68 ms  | 1825 / 1563 ms             |
| TinyGo `-opt=2`                         | 1.46 MiB | 0.49 MiB | 42 ms  | 1450 / 1238 ms             |

`-opt=2` over `-opt=z` because `z` saves 0.11 MiB gzipped but gives back all the
speed (1740 / 1614 ms).

Alternatives measured:

- GopherJS, on the search kernel alone: 2629 ms against TinyGo's 1110 ms and the
  Go toolchain's 1585 ms, and it stops at Go 1.21, which the library has passed.
- `-panic=trap`: 0.38 MiB gzipped instead of 0.49, and it works, but every panic
  becomes a bare `unreachable`, with no message and no deferred calls, and the
  standard library's own uses of `recover` go too. `encoding/json` and `fmt` turn
  some failures into ordinary errors that way. Not worth 0.11 MiB today; easy to
  revisit, since only a flag changes.

Not measured: a port to Rust or C++, or by hand to TypeScript. All of them mean a
second implementation of the library to keep in step.

Threads are out of reach for both Go compilers: wasm threads are open upstream
(golang/go#28631) and `-scheduler=threads` does not build for wasm. Parallelism
in the browser means several instances in workers.

## Consequences

- **`int` and `uint` are 32 bits wide in the module.** Nothing warns when code
  overflows them. `VanillaState` did, and is now a `uint64`. `make test` and CI
  run the siteswap tests with `GOARCH=386` so the next one fails a test rather
  than giving a wrong answer in the browser, and 64-bit arithmetic stays cheap
  in wasm.
- **Running out of memory traps** instead of exiting the Go program, so the
  worker treats `WebAssembly.RuntimeError` as the module dying and the page starts
  a fresh worker. Panics still come back as an `{error}`, though with less detail
  (`index out of range`, without the index).
- **Big searches use more memory.** TinyGo doubles its heap, so the largest prime
  search measured peaks at 512 MiB against 299 MiB, and its collector slows near
  a full heap. Small searches use less (16 against 24 MiB).
- **Stacks do not grow.** The default 64 KB fails silently: a prime search more
  than about 1000 levels deep hung rather than reporting anything. The searches
  recurse once per throw at about 64 bytes a level, and the prime search takes at
  most 4845 states, so 512 KB holds the longest pattern it can be asked for (1200
  levels was run for real; searches much longer than that take too long to finish
  on either compiler). The UI slider stops at period 11, but the `period` URL
  parameter is not clamped. The cost: TinyGo allocates a stack per call from
  JavaScript, which adds about 0.1 ms to each call and nothing to a search.
- **Building needs TinyGo.** `scripts/tinygo.sh` installs it (about 188 MB to
  download, about 250 MB on disk, shared by worktrees), and CI caches it.
- **A Go upgrade can need a TinyGo upgrade**: 0.44 takes Go 1.25 to 1.27.
- **The tests still run on the Go toolchain.** The vitest suite is what runs
  against a real TinyGo build. Before adopting it, 50,329 calls compared between
  the two builds, 12,710 of them successful and the rest error paths, differed
  only in the wording of one panic message.
