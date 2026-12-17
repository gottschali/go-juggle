# Go Juggle

[![Go test coverage](https://github.com/gottschali/go-juggle/raw/coverage/coverage.svg)](https://github.com/gottschali/go-juggle/actions/workflows/ci.yml?query=branch%3Amain)

Yet another siteswap library - this time as a Go CLI and a modern webapp.
This project serves as an outlet for my juggling programming experiments. Maybe it will be useful to you too.
The project started as a Go library, which now powers a

- Web application at <https://juggle.ch/>, for every day use
- Command line interface, for the terminal power users
- API <https://juggle.ch/api/v1>, you could integrate in your tool or site
- MCP Server <https://juggle.ch/mcp> which let's your LLM of choice work directly with siteswaps

The scope of the project has become quite large and can be broadly classified into these three goals:

1. Classical siteswap tools, such as
   - [x] infos like primeness, excitedness, orbits, ...
   - [x] generator
   - [x] state diagrams
   - [x] animator
   - [x] notations: standard siteswap, multiplex, sync, and basic passing notation.

2. Learning: Interactively explore siteswaps and the theory of juggling
   - [x] using the state graph
   - [x] picking from a matrix
   - [x] by literal siteswap transformation
   - [x] juggling cards

3. Practice tools
   - [x] trick lists
   - [x] Practice Logs
   - [x] Synced with a user account
   - [-] Suggest practice with spaced repetition
   - Trackers, integrated for painless training logging
     - [-] Audio based juggling counter
     - [-] Smartwatch catch counter <https://github.com/gottschali/CatchCounter>
     - [-] Video tracker and analysis
   - [x] Library of well known patterns
   
If you have any bugs, feedback or idea please also open an issue.

## Design

The project is structured to clearly separate the core library from the web API.

- The independent core library (`pkg/siteswap`) contains all parsing, validation, and utility logic.
- Service layer 
- Uses a progressive webapp such that it can be used offline.
- The go library is shared as web assembly for reuse.

### Deploy with Docker

To run the full application yourself, you can use the provided docker image:

```bash
# Pull and run from GitHub Container Registry
docker run -p 8080:8080 ghcr.io/gottschali/go-juggle:latest
```

Or building it yourself manually:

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

#### State Diagrams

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

Draw the classical ladder diagram where hands are rows and the beats on the horizontal axis.
The toss and catch locatino of props are connected with arcs.
To draw a single axis pass `--hands 1`.
The lenght is controlled with `--repeat`.
Disco with `--color` `orbit`, `prop`, or `height` :)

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

A ○ is where a throw lands after the last beat shown.
Sync also works:

```bash
siteswap-cli ladder "(4,2x)(2x,4)" --repeat 2
```

(This needs a proper monospace font to be displayed correctly)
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

- `transition` finds a shortest siteswap that juggles each of the given patterns once
- `edge-cover` a shortest walk through every transition of a state graph.

```bash
siteswap-cli transition 531 441 51 --one-way
siteswap-cli edge-cover --props 3 --height 5 --open
```

#### Your trick library and practice log

It's possible to access your trick library and logs by logging in to <https://juggle.ch> on the commandline or to supply your own server with `--server`.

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

The session is kept in `go-juggle/cli.json` in your config directory until `siteswap-cli logout`.

#### JSON, as the API answers

Every command that does what an API operation does takes `--json` and prints the API's response, so a script can switch between the two:

```bash
siteswap-cli info 531 --json
# the same as
curl https://juggle.ch/api/v1/info/531
```



## MCP server

Let an AI assistant analyze, generate and animate siteswaps.
Add `https://juggle.ch/mcp` as a remote server with the default settings.
Follow the instructions for your tool.
As an example, this works for claude:

```sh
claude mcp add --transport http juggle https://juggle.ch/mcp
```


## Acknowledgements

I am thankful for all the contributors to the juggling software and theory world.
In no particular oder:

- [The Passing Zone](https://passing.zone/)

- [Juggledex](https://skilldex.org/home)

- <https://libraryofjuggling.com/>

- <https://juggling-records.com/>

- _James Cozen's_ [Video Tracker](https://github.com/Jamesmcozens/Bimodal-Multi-Object-Localisation-Siteswap-Inference-and-Analysis-for-Competitive-Juggling)

- _Jack Boyce's_ [Juggling Lab](https://github.com/jkboyce/jugglinglab)

- [The Mathematics of Juggling](https://link.springer.com/book/10.1007/b98883) by _Burkard Polster_

- The grammar is based on _Christian Helbling_'s [siteswap grammar](https://github.com/helbling/passist/blob/symmetric/src/lib/extended_siteswap.mjs).

- [_Matt Hall_'s siteswap list](https://jugglesensei.net/SiteswapFun1.htm) including _Sean Gandini_'s Siteswap Cards, as test suits for the parser

- _Christian Kästner_'s [CompatSiteswaps](https://github.com/ckaestne/CompatSiteswaps): its [named siteswaps](https://github.com/ckaestne/CompatSiteswaps/blob/master/named-siteswaps.txt), also for tests, and the four-handed passing interfaces the generator filters by. Also I recommend his [modern passing book](https://ckaestne.github.io/modernpassing/).

- [siteswap.js](https://github.com/neunato/siteswap.js) by _neunato_, inspiration for the siteswap api and states generation

- _Christophe Prechac_, whose idea Prechac notation is, and [PrechacThis](https://github.com/prechac/prechacthis) by _Jochen Pfeiffer_ and _flowma_ with its rewrite [prechac_this](https://github.com/jjochen/prechac_this) (MIT) by _Jochen Pfeiffer_: the notation and link format the Prechac conversion follows. [passist](https://github.com/helbling/passist) by _Christian Helbling_ showed the link from a four-handed siteswap to it.

- _everyone_ else I forgot to mention here

