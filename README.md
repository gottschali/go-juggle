# Go Juggle

[![Coverage of pkg/siteswap](https://github.com/gottschali/go-juggle/raw/coverage/coverage.svg)](https://github.com/gottschali/go-juggle/actions/workflows/ci.yml?query=branch%3Amain)

Yet another siteswap library - this time as a Go cli and a modern webapp.

This project serves as an outlet for my juggling programming experiments. Maybe it will be useful to you too.


The project started as a Go library, which powers a

- Web application at <https://juggle.ch/>, for every day use
- Command line interface, for the terminal power users
- API <https://juggle.ch/api/v1>, you could integrate in your tool or site


So far the focus is on _vanilla_ siteswaps.
Synchronous and multiplex support is work in progress.
If you are interested in passing consider these awesome resources and tools <https://passist.org/>, <https://passing.zone/>, <https://ckaestne.github.io/modernpassing/>.


The scope of the project has become quite large and can be broadly classified into these four goals:

1. Classical siteswap tools, such as
   - [x] infos like primeness, excitedness, orbits, ...
   - [x] generator
   - [x] state diagrams
   - [ ] animator

2. Interactively build and explore siteswaps
   - [x] using the state graph
   - [x] picking from a matrix
   - [x] by literal siteswap transformation

3. Practice tools
   - [ ] trick lists
   - [ ] Practice Logs
   - [ ] Synced with a user account
   - [ ] Suggest practice with spaced repetition
   - Trackers, integrated for painless training logging
     - [ ] Maybe work on and make [audio juggling counter](https://github.com/gottschali/juggling-counter) usable
     - [ ] Smartwatch catch counter <https://github.com/gottschali/CatchCounter>
     - [ ] Vision based tracker and analysis using [Bimodal-Multi-Object-Localisation-Siteswap-Inference-and-Analysis-for-Competitive-Juggling](https://github.com/Jamesmcozens/Bimodal-Multi-Object-Localisation-Siteswap-Inference-and-Analysis-for-Competitive-Juggling) 
   - [ ] Library of well known patterns

 4. Didactic tools
   - Add explainers and blog post with interactive elements (in the style of https://ciechanow.ski/)
   - For example I would like to explain the theory behind the longest prime siteswaps
   - Explain the maths, physics and algorithms behind juggling
   
For more detailed planning see the issues.
If you have any bugs, feedback or idea please also open an issue.

## Design

The project is structured to clearly separate the core library from the web API:

- The independent core library (`pkg/siteswap`) contains all parsing, validation, and utility logic.
- The web API (using [gin-gonic](https://github.com/gin-gonic/gin)) is implemented in a separate package (`internal/web`) and entrypoint (`cmd/server`). This exposes the library functionality via REST endpoints under `/api/v1`.
- The frontend (`apps/web/`) is a React + Vite + Mantine SPA that consumes the API. It builds into `static/app`, which the Go server serves.
- Uses a progressive webapp such that it can be used offline.
- The go library is shared as web assembly for reuse.


For frontend development with hot reload, run the Vite dev server next to the backend (it proxies `/api` to :8080):

```bash
cd apps/web && pnpm run dev   # http://localhost:5173
```

### Database (local dev)

```bash
make db-up      # Postgres in a docker/podman container, dev + test databases, migrated
make seed       # test users, example tricks and lists, built-in lists (Library of Juggling)
make db-reset   # drop the dev database, migrate, reseed
make db-redo    # roll back the latest migration and re-apply it
make test-db    # go test ./... including the Postgres-backed tests
make sqlc       # regenerate internal/db/gen after changing internal/db/queries
make docs       # regenerate doc/schema after changing a migration
```

After seeding, log in as `dev@example.com` / `devpassword123` (or `test@example.com` / `testpassword123`).

`go run ./cmd/devdb --help` lists the rest (`down`, `rollback`, `status`, `psql`, `destroy`); `--test` points any of them at the test database.

### Deploy with Docker

CI builds the image and pushes it to the GitHub Container Registry, so a deployment pulls rather than builds (building on the server runs it out of memory).

```bash
# Pull and run the latest main
docker run -p 8080:8080 ghcr.io/gottschali/go-juggle:latest
```

Or build it yourself:

```bash
# Build the image
docker build -t go-juggle:latest .

# Run the container
docker run -p 8080:8080 go-juggle:latest
```

#### Preview deployments

Every pull request from this repository publishes its own image, once its `go-test` and `workspace` jobs pass, under three tags:

| Tag | Points at |
| --- | --- |
| `pr-<number>` | that pull request, rebuilt on each push to it |
| `preview` | whichever pull request built last |
| `sha-<commit>` | one commit, immutable |

Point a Dokploy app at `ghcr.io/gottschali/go-juggle:preview` for a single shared preview environment, or at `ghcr.io/gottschali/go-juggle:pr-<number>` for an app dedicated to one pull request. The package is public, so no registry credentials are needed.

To have CI redeploy the shared app itself, put that app's Dokploy deploy webhook URL into the repository secret `DOKPLOY_PREVIEW_WEBHOOK`; CI `POST`s to it after pushing the image. Without the secret the images are still pushed and nothing is redeployed. A dedicated per-pull-request app is redeployed from Dokploy instead, since one webhook only reaches one app.

The sidebar of a preview build shows `pr-<number>` as its version, linking to the head commit it was built from.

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


## Acknowledgements

I am thankful for all the contributors to the juggling software and theory world.
Especially for

- _Jack Boyce's_ [Juggling Lab](https://github.com/jkboyce/jugglinglab)

- [The Mathematics of Juggling](https://link.springer.com/book/10.1007/b98883) by _Burkard Polster_

- The grammar is based on _Christian Helbling_'s [siteswap grammar](https://github.com/helbling/passist/blob/symmetric/src/lib/extended_siteswap.mjs).

- [_Matt Hall_'s siteswap list](https://jugglesensei.net/SiteswapFun1.htm) including _Sean Gandini_'s Siteswap Cards, as test suits for the parser

- [Named siteswaps](https://github.com/ckaestne/CompatSiteswaps/blob/master/named-siteswaps.txt) by _Christian Kästner_, also for tests.

- [siteswap.js](https://github.com/neunato/siteswap.js) by _neunato_, inspiration for the siteswap api and states generation

- _everyone_ else I forgot to mention here

