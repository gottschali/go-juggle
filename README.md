# Go Juggle

Yet another siteswap library - this time in Go

## Roadmap

- Classic Siteswap
  - Parsing: a string to an internal siteswap type
  - Validation: is this a valid siteswap
  - Information: compute number of balls, period, orbits, minimal composition, excited, ...
  - Generation: generate all valid siteswaps under constraints:
    - number of balls
    - max/min height
    - filter heights
    - period (min/max/exact)
    - length of the description
  - Find Entry/Exit patterns
    - Given a siteswap, find the shortest sequence that leads to an excited siteswap
    - more general: between arbitrary siteswaps
- Utilities
  - Sprungify: turn a siteswap into a sprung one
  - Juggling Graph: for visualization
- Synchronous
  - `(l, r)` notation where `l` and `r` denote the left and right hand respectively
- Support JIF (Juggling Interchange Format)
  - (un)/marshal to a common format for interoperatbility with other tools/generators
- Multiplex
  - Allow multiple throws from the same hand
- Passing

## Design

The project is structured to clearly separate the core library from the web API:

- The core library (`pkg/siteswap`) contains all parsing, validation, and utility logic.  
  This package can be imported and used independently by other Go projects, without any web dependencies.
- The web API (using [gin-gonic](https://github.com/gin-gonic/gin)) is implemented in a separate package (`internal/web`) and entrypoint (`cmd/server`).  
  This exposes the library functionality via REST endpoints.
- Later, we may add a frontend.

This separation ensures that users of the library are not required to install any web-related dependencies.

## Setup

Requires a go installation.
For convenience, you can use the scripts in the makefile (run, lint, ...).