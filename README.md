# Go Juggle

[![Go test coverage](https://github.com/gottschali/go-juggle/raw/coverage/coverage.svg)](https://github.com/gottschali/go-juggle/actions/workflows/ci.yml?query=branch%3Amain)

[Go Juggle](https://juggle.ch/) is where I experiment with juggling and programming.
It started as a Go library for siteswaps, the notation jugglers use to describe
a sequence of throws. The same library now powers the web app, CLI, REST API
and MCP server. The browser runs it locally through WebAssembly.

## Try it

Start with [441](https://juggle.ch/apps/info?pattern=441), a three-ball pattern.
Each number tells you how many beats later that throw lands. The two 4s
return to the hands that threw them. The 1 crosses to the other hand.

- **Explore patterns.** Generate siteswaps, check validity, find orbits
  and prime patterns, or see a pattern in the animator and ladder diagram.
  Try synchronous throws, multiplexes, passing and polyrhythms.
- **Learn the theory.** Walk a state graph, rearrange throws or build
  patterns with juggling cards.
- **Practise.** Save tricks to lists, plan sessions, set goals and log
  runs offline. Start as a guest or sign in to sync across devices.
  Spaced reviews, badges, a public profile and a practice map are available.
  The audio counter, [watch counter](https://github.com/gottschali/CatchCounter)
  and video tracker are experimental.

[Changelog](https://juggle.ch/changelog) · [Report a bug or suggest an idea](https://github.com/gottschali/go-juggle/issues) · [Contributing](CONTRIBUTING.md)

## Run locally

For development, follow the [setup instructions](CONTRIBUTING.md#setup)
and run `make dev`. This starts the Go server, Postgres and the web app
at <http://localhost:5173>.

To try the siteswap tools with Docker, open <http://localhost:8080> after running

```sh
docker run --rm -p 127.0.0.1:8080:8080 ghcr.io/gottschali/go-juggle:latest
```

Accounts, trick lists and practice logs need Postgres. Set `DATABASE_URL`
to a database reachable from the container and add `-e DATABASE_URL`
before the image name. The server applies migrations on startup.
To build the image yourself, run `docker build -t go-juggle .` and use
`go-juggle` in place of the registry image.

## Command line

Download `siteswap-cli` for Linux, macOS or Windows from the
[latest release](https://github.com/gottschali/go-juggle/releases/latest),
or install it with Go:

```sh
go install github.com/gottschali/go-juggle/cmd/siteswap-cli@latest
```

The downloads are not signed, so macOS and Windows may warn about them. On
macOS, run `xattr -d com.apple.quarantine siteswap-cli` to allow it.

In a checkout, `make install` installs it from source, and
`go run ./cmd/siteswap-cli` runs it without installing.

```sh
siteswap-cli info 441
siteswap-cli generate --props 3 --height 5
siteswap-cli ladder 441 --repeat 2
siteswap-cli transition 531 441 51 --one-way
siteswap-cli edge-cover --props 3 --height 5 --open
siteswap-cli help
```

The ladder traces each throw from release to catch. An open circle marks
a landing beyond the last beat shown.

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

Use `siteswap-cli diagram --props 3 --height 5` for a text state diagram.
With Graphviz installed, draw the state graph for a single pattern.

```sh
siteswap-cli states graph 741 | dot -Tsvg -o graph_741.svg
```

![State graph for 741](assets/graph_741.svg)

Compare the full three-ball graph up to height five in the
[dot](assets/dot_3p5h.svg), [circo](assets/circo_3p5h.svg) and
[sfdp](assets/sfdp_3p5h.svg) layouts.

### Practice log

Log in to juggle.ch or pass `--server` for your own instance.

```sh
siteswap-cli login --email me@example.com
siteswap-cli tricks add 441 --name Backcrosses
siteswap-cli practice log 441 --catches 42
siteswap-cli practice list --trick 441
siteswap-cli logout
```

The CLI stores your session in `go-juggle/cli.json` under your user
configuration directory until you log out.

## Go library, REST API and MCP

Import [`github.com/gottschali/go-juggle/pkg/siteswap`](pkg/siteswap)
and call `siteswap.New("441")` to analyse a pattern in Go.

The CLI's `--json` flag returns the same data as the corresponding
[REST API operation](https://juggle.ch/api/v1/openapi.yaml).

```sh
siteswap-cli info 531 --json
curl https://juggle.ch/api/v1/info/531
```

To analyse, generate or animate patterns from an AI assistant, add
`https://juggle.ch/mcp` as a remote MCP server. For Claude Code, run

```sh
claude mcp add --transport http juggle https://juggle.ch/mcp
```

## Acknowledgements

I am thankful for all the contributors to the juggling software and theory world.

- [The Passing Zone](https://passing.zone/)
- [Juggledex](https://skilldex.org/home)
- <https://libraryofjuggling.com/>
- <https://juggling-records.com/>
- _James Cozens'_ [Video Tracker](https://github.com/Jamesmcozens/Bimodal-Multi-Object-Localisation-Siteswap-Inference-and-Analysis-for-Competitive-Juggling)
- _Jack Boyce's_ [Juggling Lab](https://github.com/jkboyce/jugglinglab), whose hand movements many of the animator's styles are built from, and [jprime](https://github.com/jkboyce/jprime), which the search for prime patterns is ported from
- [The Mathematics of Juggling](https://link.springer.com/book/10.1007/b98883) by _Burkard Polster_
- _Christian Helbling_'s [passist](https://github.com/helbling/passist): its [siteswap grammar](https://github.com/helbling/passist/blob/symmetric/src/lib/extended_siteswap.mjs) takes a similar approach to ours, and it showed the link from a four-handed siteswap to Prechac notation
- _Kilian_'s [parameterized club](https://github.com/kilian-m/parameterized_club), the shape of the animator's clubs
- [The Juggling Edge](https://www.jugglingedge.com), for its events
- The [Juggling Wiki](https://juggle.fandom.com), quoted in the glossary
- Everyone who shares pictures on [Wikimedia Commons](https://commons.wikimedia.org)
- [_Matt Hall_'s siteswap list](https://jugglesensei.net/SiteswapFun1.htm) including _Sean Gandini_'s Siteswap Cards, as test cases for the parser
- _Christian Kästner_'s [CompatSiteswaps](https://github.com/ckaestne/CompatSiteswaps): its [named siteswaps](https://github.com/ckaestne/CompatSiteswaps/blob/master/named-siteswaps.txt), also for tests, and the four-handed passing interfaces the generator filters by. I also recommend his [modern passing book](https://ckaestne.github.io/modernpassing/).
- [gunswap](https://github.com/yDgunz/gunswap) by _Eric Gunther_, for how the animator's hands match a prop's speed at the throw and the catch
- [siteswap-diagram](https://github.com/oisincar/siteswap-diagram) by _oisincar_, whose text state diagrams ours reproduce
- [Juggle Suggest 2](https://github.com/JoshMermel/juggle-suggest2) by _Josh Mermelstein_, whose completion of a typed siteswap ours follows
- [siteswap.js](https://github.com/neunato/siteswap.js) by _neunato_, inspiration for the siteswap API and state generation
- _Christophe Prechac_, whose idea Prechac notation is, and [PrechacThis](https://github.com/prechac/prechacthis) by _Jochen Pfeiffer_ and _flowma_ with its rewrite [prechac_this](https://github.com/jjochen/prechac_this) (MIT) by _Jochen Pfeiffer_: the notation and link format the Prechac conversion follows.
- _everyone_ else I forgot to mention here

## License

Go Juggle is source available under the [PolyForm Noncommercial License 1.0.0](LICENSE.md).
You may use, change and share it for any noncommercial purpose, as long as you pass on the license and its attribution notices.
For commercial use, please ask first: post@juggle.ch.

Some files are by others and have their own terms, listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
