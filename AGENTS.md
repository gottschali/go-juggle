# Go Juggle - Siteswap Juggling Pattern Library

Go Juggle is a comprehensive Go library and toolkit for analyzing, generating, and visualizing siteswap juggling patterns. It includes a core library, CLI tool, and web server with REST API.

**Always reference these instructions first and fallback to search or bash commands only when you encounter unexpected information that does not match the info here.**

## Working Effectively

### Bootstrap and Build the Repository

Execute these commands in order. **NEVER CANCEL** any long-running commands.

```bash
# Install golangci-lint if needed (one-time setup)
go install github.com/golangci/golangci-lint/cmd/golangci-lint@latest

# Generate parser from grammar files
make generate  # Takes ~15 seconds. NEVER CANCEL. Set timeout to 60+ seconds.

# Build both CLI and server binaries
make build     # Takes ~30 seconds. NEVER CANCEL. Set timeout to 90+ seconds.

# Run all tests
make test      # Takes ~10 seconds. NEVER CANCEL. Set timeout to 30+ seconds.
```

### Run Applications

#### CLI Tool

```bash
# Build if not already done
make build

# Get help and available commands
./bin/siteswap-cli help

# Generate siteswap patterns
./bin/siteswap-cli generate -h -5                    # 3 props, heights 0-5
./bin/siteswap-cli generate -n 3 -p 4 -h 6          # 3 props, period 4, height 6
./bin/siteswap-cli generate -n 5 -h -7 -exclude 1,2 # 5 props, exclude heights 1,2

# Analyze a specific pattern
./bin/siteswap-cli info 531
./bin/siteswap-cli info "(4,4x)"

# Generate state diagrams
./bin/siteswap-cli diagram -n 3 -h 5
```

#### Web Server

```bash
# Start the web server
make run       # NEVER CANCEL. Server runs indefinitely. Set timeout to 300+ seconds for startup.

# Or run manually
DEV=1 go run ./cmd/server     # Server starts on port 8080

# Test the server (in another terminal)
curl http://localhost:8080/api/v1/health
curl http://localhost:8080/                     # Web interface
```

## Validation

### Lint and Format Code

```bash
# IMPORTANT: Lint before committing - all code must pass linting
make lint      # Takes ~15 seconds. NEVER CANCEL. Set timeout to 60+ seconds.
```

## Repository Structure

### Architecture Overview

The repository is organized into several key components:

- **Core Library**: The main logic for parsing, generating, and validating siteswap patterns.
- **Service Layer** `internal/services/`: Handles parsing and calls into the core library. Common entry point for the following applications.
- **CLI Tool**: A command-line interface for interacting with the library.
- **Web Server**: A REST API and web interface for the library.

### Core Library (`pkg/siteswap/`)

- **Types**: `siteswap.go`, `vanilla.go`, `throw.go` - Core data structures
- **States**: `states.go` - State transition logic and validation
- **Generator**: `generator.go` - Generates valid siteswap patterns
- **Diagrams**: `diagram.go` - ASCII state diagram generation
- **Graphs**: `graph.go` - Graph representation and traversal
- **Tests**: `*_test.go` - Most files have an associated test.
- **Parser**: `parser.go`, `grammar.peg` - Parses siteswap notation strings
  - Uses peg (parsing expression grammar) for robust parsing
  - those should rarely need changes

Whenever you extend the core library, **always** add tests to the relevant `*_test.go` files.

### Web Services

- use gin-gonic framework for the web server.
- tempel is used for HTML templating, the templates are in `internal/templates/`
  - base is the main layout and page components must extend it. This contains the master css.
  - Do not add css to a component, unless specifically needed. Add to base.css instead.
  - Do not hard-code values, use variables instead.
- huma for the api and OpenAPI spec generation
- Later we will include htmx and alpine.js for interactivity

Making changes to UI requires user confirmation.

### CLI

- Cobra framework for command structure
- calls services commands

### Build Configuration

- **Makefile**: Main build commands (generate, build, test, lint, run)
- **go.mod**: Go 1.24.3, dependencies for web framework, parser generator
- **Dockerfile**: Multi-stage build for containerized deployment
- **CI**: `.github/workflows/ci.yml` - GitHub Actions pipeline

## Development Workflow

### Making Changes to Core Library

1. Edit files in `pkg/siteswap/`
2. **Always run tests**: `make test`
3. **Always run linting**: `make lint`
4. **Test CLI functionality**: Run validation scenarios
5. **Test web server**: Start server and test API endpoints

### Making Changes to Grammar

1. Edit `pkg/siteswap/grammar.peg`
2. **Regenerate parser**: `make generate` (Takes ~15 seconds, NEVER CANCEL)
3. **Rebuild**: `make build`
4. **Test thoroughly**: Verify parsing of various siteswap patterns

### Making Changes to Templates  

1. Edit files in `internal/templates/`. Make sure you add no duplicated codes. Whenever possible, reuse existing components.
2. **Test web interface**: Start server with `make run` and verify UI changes

## Key Commands Reference

```bash
# Essential build commands
make build                      # Build binaries (30s, NEVER CANCEL)  
make test                       # Run tests (10s, NEVER CANCEL)
make lint                       # Lint code (15s, NEVER CANCEL)
make run                        # Start web server (NEVER CANCEL)
make generate                    # Generate parser (15s, NEVER CANCEL)

# CLI examples
./bin/siteswap-cli help         # Show all commands
./bin/siteswap-cli generate -h -5    # Generate patterns
./bin/siteswap-cli info 531     # Analyze pattern
./bin/siteswap-cli diagram -n 3 -h 5 # Create diagram

```
