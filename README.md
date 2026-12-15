# Go Juggle

[![Go test coverage](https://github.com/gottschali/go-juggle/raw/coverage/coverage.svg)](https://github.com/gottschali/go-juggle/actions/workflows/ci.yml?query=branch%3Amain)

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
- The web API (using [huma](https://huma.rocks) on Go's `net/http`) is implemented in a separate package (`internal/web`) and entrypoint (`cmd/server`). This exposes the library functionality via REST endpoints under `/api/v1`.
- The frontend (`apps/web/`) is a React + Vite + Mantine SPA that consumes the API. It builds into `static/app`, which the Go server serves.
- Uses a progressive webapp such that it can be used offline.
- The go library is shared as web assembly for reuse.


For development with hot reload, `make dev` starts the database, the backend and the Vite dev server (which proxies `/api` to the backend) together; Ctrl-C stops them:

```bash
make dev        # http://localhost:5173
```

### Database (local dev)

```bash
make db-up      # Postgres in a docker/podman container, dev + test databases, migrated and seeded
                # (or without one: scripts/with-postgres make test, scripts/with-postgres make dev)
go run ./cmd/devdb --help
```

`make dev` and `make run` bring the database up themselves. Each git worktree gets databases of its own. Log in as `dev@example.com` / `devpassword123` (or `test@example.com` / `testpassword123`; `admin@example.com` / `adminpassword123` is an admin).


### Deploy with Docker

```bash
# Pull and run from GitHub Container Registry
docker run -p 8080:8080 ghcr.io/gottschali/go-juggle:latest
```

Or manually:

```bash
# Build the image
docker build -t go-juggle:latest .

# Run the container
docker run -p 8080:8080 go-juggle:latest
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

#### Ladder Diagrams

Draws the hands as rows, the beats along them and every throw as an arc or a path from its beat to its landing.
`--hands 1` draws a single axis, `--repeat` takes `period`, `full` (the full period, after which every prop is back in its hand) or a number of periods, and `--color` colours the throws by `orbit`, `prop` or `height` on a terminal.
A ○ is where a throw lands after the last beat shown.

```bash
siteswap-cli ladder 441 --repeat 2
```

```text
441: props 3, site orbits 1, span 6, full period 18

       ╭──────4──────╮ ╭──────4──────╮
R    ─●┴──────●┬─────┴●┴─────┬○──────┴○─
               │            ╭╯
               ╰╮          ╭╯
                ╰╮         │
L    ─────●┬─────┴●┬─────┬●┴─────┬○─────
           ╰──────4┼─────╯       │
                   ╰──────4──────╯

      0   1   2   3   4   5   6   7   8
```

Sync, multiplex and passing patterns work too; in this sync pattern the crossing throws (2x) run between the rows:

```bash
siteswap-cli ladder "(4,2x)(2x,4)" --repeat 2
```

```text
(4,2x)(2x,4): props 3, site orbits 3, span 4, full period 4

       ╭──────4──────╮ ╭──────4──────╮
R    ─●┴─────┬●┬─────┴●┴─────┬●┬─────┴○─────────
           ╭─╯ ╰─╮         ╭─╯ ╰─╮
         ╭─╯     ╰─╮     ╭─╯     ╰─╮
       ╭─╯         ╰─╮ ╭─╯         ╰─╮
L    ─●┴──────●┬─────┴●┴─────┬●┬─────┴○──────┬○─
               ╰──────4──────╯ ╰──────4──────╯

      0   1   2   3   4   5   6   7   8   9  10
```

#### State Diagrams

Requires the graphviz installed.

```bash
siteswap-cli states graph --props 3 --height 5 | dot -Tsvg -o graph_3p5h.svg
```

By replacing `dot` with `circo`, `sfdp` you get different layouts:

- ![dot](./assets/dot_3p5h.svg)
- ![circo](./assets/circo_3p5h.svg)
- ![sfdp](./assets/sfdp_3p5h.svg)

The graphs can get complicated for large heights.
It's possible to show the state graph of a single pattern:

```bash
siteswap-cli states graph 741 | dot -Tsvg -o graph_741.svg
```

![741](./assets/graph_741.svg)

#### Transitions and edge covers

`transition` finds a shortest siteswap that juggles each of the given patterns once; `edge-cover` a shortest walk through every transition of a state graph.

```bash
siteswap-cli transition 531 441 51 --one-way
siteswap-cli edge-cover --props 3 --height 5 --open
```

#### Your trick library and practice log

Log in to <https://juggle.ch> (or your own server with `--server`) to work with your account's tricks and practice log from the shell.
A trick is named by its id or its siteswap.

```bash
siteswap-cli login --email me@example.com
siteswap-cli tricks add 441 --name Backcrosses
siteswap-cli tricks list --search mills
siteswap-cli tricks edit 441 --difficulty 5
siteswap-cli practice log 441 --catches 42
siteswap-cli practice log 531 --catches 120 --seconds 45
siteswap-cli practice list --trick 441
siteswap-cli tricks show 441
```

The session is kept in `go-juggle/cli.json` in your config directory (`$GOJUGGLE_CONFIG` to put it elsewhere), readable by you alone, until `siteswap-cli logout`.

#### JSON, as the API answers

Every command that does what an API operation does takes `--json` and prints the API's response, so a script can switch between the two:

```bash
siteswap-cli info 531 --json
# the same as
curl https://<server>/api/v1/info/531
```

A test (`cmd/siteswap-cli/sync_test.go`) holds the CLI to the API: every siteswap operation has a command, every query parameter a flag, and `--json` the same answer.


## MCP server

Let an AI assistant analyze, generate and animate siteswaps. The hosted server needs no setup:

```sh
claude mcp add --transport http juggle https://juggle.ch/mcp
```

For Claude Desktop, Cursor and others, add `https://juggle.ch/mcp` as a remote server. To run it locally
over stdio, `make mcp-ui build` and point the client at `bin/juggle-mcp` (`JUGGLE_API_URL` selects the API).

## Acknowledgements

I am thankful for all the contributors to the juggling software and theory world.
Especially for

- _Jack Boyce's_ [Juggling Lab](https://github.com/jkboyce/jugglinglab)

- [The Mathematics of Juggling](https://link.springer.com/book/10.1007/b98883) by _Burkard Polster_

- The grammar is based on _Christian Helbling_'s [siteswap grammar](https://github.com/helbling/passist/blob/symmetric/src/lib/extended_siteswap.mjs).

- [_Matt Hall_'s siteswap list](https://jugglesensei.net/SiteswapFun1.htm) including _Sean Gandini_'s Siteswap Cards, as test suits for the parser

- _Christian Kästner_'s [CompatSiteswaps](https://github.com/ckaestne/CompatSiteswaps): its [named siteswaps](https://github.com/ckaestne/CompatSiteswaps/blob/master/named-siteswaps.txt), also for tests, and the four-handed passing interfaces the generator filters by.

- [siteswap.js](https://github.com/neunato/siteswap.js) by _neunato_, inspiration for the siteswap api and states generation

- _everyone_ else I forgot to mention here

