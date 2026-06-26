# Go Juggle

[![Go Coverage](https://github.com/gottschali/go-juggle/wiki/coverage.svg)](https://raw.githack.com/wiki/gottschali/go-juggle/coverage.html)

Yet another siteswap library - this time in Go

## Roadmap

As lofty goals, not everything will be implemented :)

- Classic Siteswap
  - [-] Parsing: a string to an internal siteswap type
    - [x] Standard async
    - [x] Synchronous
    - [x] Multiplex
    - [-] Passing
  - [-] Validation: is this a valid siteswap
    - [x] classic
    - [ ] multiplex
    - [ ] sync
    - [ ] pass
    - [ ] handle `*`
  - Information: compute
    - [x] number of balls
    - [-] states
    - [-] period vs fullPeriod
    - [ ] orbits
    - [ ] minimal composition
      - For prime patterns, it's itself
    - [ ] excited / base
      - For base patterns, the initial state is equal to the 1-state
  - Generation: generate all valid siteswaps
    - classic states approach
    - enumeration approach
    - constraints:
      - number of balls
      - max/min height
      - filter heights
      - period (min/max/exact)
      - length of the description
  - Find Entry/Exit patterns
    - Given a siteswap, find the shortest sequence that leads to an excited siteswap
    - more general: between arbitrary siteswaps
  - Transitions
    - transitioning between sync and async
- Utilities
  - Constructors to build up a siteswap piece by piece
  - "Sincify": turn a one-handed siteswap symbolically into an async one
  - "Sprungify": turn a siteswap into a sprung one
  - Convert to other notations, e.g., JugglingLab for use with their gif generator.
  - CLI command
- Support [jif](https://github.com/helbling/jif) (Juggling Interchange Format)
  - (un)/marshal to a common format for interoperatbility with other tools/generators
- Multiplex
  - Allow multiple throws from the same hand
- Passing
- UI
  - State transition table
  - UI: Ladder diagram
    - or just embed from passist?
    - Sync (two hands)
    - Standard siteswaps (either view as one hand or "sincify")
    - Passing probably gets messy
      - for 2 passers, just give each one ladder line
  - Generate TypeScript client from Huma OpenAPI spec (planned, track via issue)

## Design

The project is structured to clearly separate the core library from the web API:

- The core library (`pkg/siteswap`) contains all parsing, validation, and utility logic.  
  This package can be imported and used independently by other Go projects, without any web dependencies.
- The web API (using [gin-gonic](https://github.com/gin-gonic/gin)) is implemented in a separate package (`internal/web`) and entrypoint (`cmd/server`).  
  This exposes the library functionality via REST endpoints under `/api/v1` (OpenAPI spec at `/api/v1/openapi.yaml`).
- The frontend (`frontend/`) is a React + Vite + Mantine SPA that consumes the API. It builds into `static/app`, which the Go server serves.

This separation ensures that users of the library are not required to install any web-related dependencies.

## Notation

Standard [siteswap](https://en.wikipedia.org/wiki/Siteswap#Vanilla) notations is used for asynchronous, synchronous `(l, r)`, multiplex `[xyz]`, and passing <PASSER1|PASSER2|...> .
To make an even throw cross, suffix it with the `x` modifier.
Throws can be annotated with a `p` modifier. Specifying the direction or exact location of the pass is not yet supported.

Sometimes, entries and exits to an excited siteswap are denoted with `(ENTRY)PATTERN(EXIT)`:

``` text
(45)90141(30)
(5)9140(2)
```

This opens a few issues:

- How would entries to sync patterns be notated (there should be excited sync patterns also, right?)
- a one handed sync would also be a `(5)` (not really a problem, a one handed sync is useless)

The parser does not currently support them.
We would need to think more about a suitable notation.
An option would be to use `|` as a separator (already used in passing notation, but always within `<...>`).

``` text
45|90141|30
5|9140|2
```

## Setup

Requires Go (and Node.js + pnpm for the frontend).
The Makefile has the few commands you need:

```bash
make run        # start the server on :8080
make dev        # backend with live reload (air)
make frontend   # build the frontend into static/app
make test       # Go tests
make cover      # Go test coverage for pkg/siteswap
make e2e        # Playwright end-to-end tests
make lint       # golangci-lint + eslint
```

For frontend development with hot reload, run the Vite dev server next to the backend (it proxies `/api` to :8080):

```bash
cd frontend && pnpm run dev   # http://localhost:5173
```

### Deploy with Docker

The Docker image is also automatically built and pushed to GitHub Container Registry on every push to main:

```bash
# Pull and run from GitHub Container Registry
docker run -p 8080:8080 ghcr.io/gottschali/siteswap:latest
```

Or manually:

```bash
# Build the image
docker build -t siteswap:latest .

# Run the container
docker run -p 8080:8080 siteswap:latest
```

### CLI Usage

A unified command-line interface is available for generating siteswaps and state diagrams which are available as subcommands.
It integrates nicely in the shell, e.g., you can pipe in patterns, compose the cli itself, e.g., by passing generated output to the `info` command, or filtering the output with standard tools (`grep`, `sort`, ...).

```bash
make install
# or make build to get it at ./bin/siteswap-cli
siteswap-cli help
# shows all commands
```

We give a few examples:

#### Generation

```bash
siteswap-cli generate --props 3 --height 5
```

``` text
Found 6 siteswap(s):
333
423
441
504
522
531
```

#### Diagrams

```bash
siteswap-cli diagram --props 3 --height 5
```

```text
|-------------------|
|0|0|0|0|1|1|1|1|1|1|
|0|1|1|1|0|0|0|1|1|1|
|1|0|1|1|0|1|1|0|0|1|
|1|1|0|1|1|0|1|0|1|0|
|1|1|1|0|1|1|0|1|0|0|
|-------------------|
|↻←2←1←0            |
|4→·←↑←↑←2←1←0      |
|↓ 4→·←↑←3←↑←↑←1←0  |
|↓ ↓ 4→·←↑←3←↑←2←↑←0|
|5→↓→↓→ →· ↑ ↑ ↑ ↑ ↑|
|  5→↓→ →↓→· ↑ ↑ ↑ ↑|
|    5→ →↓→↓→· ↑ ↑ ↑|
|        5→↓→ →· ↑ ↑|
|          5→ →↓→· ↑|
|              5→ →·|
|-------------------|
```

#### State Diagrams

Requires the graphviz installed.

```bash
siteswap-cli states --props 3 --height 5 | dot -Tsvg -o graph_3p5h.svg
```

By replacing `dot` with `circo`, `sfdp` you get different layouts:

- ![dot](./assets/dot_3p5h.svg)
- ![circo](./assets/circo_3p5h.svg)
- ![sfdp](./assets/sfdp_3p5h.svg)

The graphs can get complicated for large heights.
It's possible to show the state graph of a single pattern:

```bash
siteswap-cli states 741 | dot -Tsvg -o graph_741.svg
```

![741](./assets/graph_741.svg)

## TODO

- how to interpret a `px` or `xp` throw modifer?
- should we accept the `2T` modifier that would make it thrown (this has nothing to do with siteswap theory, but for convenienve the grammar could accept and ignore it)

## Acknowledgements

I am thankful for all the contributors to the juggling software and theory world.
Especially for

- The grammar is based on _Christian Helbling_'s [siteswap grammar](https://github.com/helbling/passist/blob/symmetric/src/lib/extended_siteswap.mjs).

- [_Matt Hall_'s siteswap list](https://jugglesensei.net/SiteswapFun1.htm) including _Sean Gandini_'s Siteswap Cards, as test suits for the parser

- [Named siteswaps](https://github.com/ckaestne/CompatSiteswaps/blob/master/named-siteswaps.txt) by _Christian Kästner_, also for tests.

- [siteswap.js](https://github.com/neunato/siteswap.js) by _neunato_, inspiration for the siteswap api and states generation
