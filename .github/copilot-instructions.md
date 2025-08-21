# Go Juggle - Siteswap Juggling Pattern Library

Go Juggle is a comprehensive Go library and toolkit for analyzing, generating, and visualizing siteswap juggling patterns. It includes a core library, CLI tool, and web server with REST API.

**Always reference these instructions first and fallback to search or bash commands only when you encounter unexpected information that does not match the info here.**

## Working Effectively

### Bootstrap and Build the Repository
Execute these commands in order. **NEVER CANCEL** any long-running commands - builds may take up to 2 minutes.

```bash
# Install required Go tools (one-time setup)
go install github.com/a-h/templ/cmd/templ@latest
curl -sSfL https://raw.githubusercontent.com/golangci/golangci-lint/master/install.sh | sh -s -- -b $(go env GOPATH)/bin latest
export PATH=$PATH:$(go env GOPATH)/bin

# Generate parser from grammar files
make generate  # Takes ~20 seconds. NEVER CANCEL. Set timeout to 60+ seconds.

# Build both CLI and server binaries
make build     # Takes ~35 seconds. NEVER CANCEL. Set timeout to 90+ seconds.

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

# Or run manually with template generation
go tool templ generate  # Takes ~5 seconds
go run ./cmd/server     # Server starts on port 8080

# Test the server (in another terminal)
curl http://localhost:8080/api/v1/health
curl http://localhost:8080/                     # Web interface
```

## Validation

### Always Test These Scenarios After Making Changes
1. **CLI Pattern Generation**: Run `./bin/siteswap-cli generate -h -5` and verify it outputs 6 siteswaps including "333", "423", "531"
2. **CLI Pattern Analysis**: Run `./bin/siteswap-cli info 531` and verify it shows Props: 3, Period: 3, Prime: true
3. **CLI State Diagram**: Run `./bin/siteswap-cli diagram -n 3 -h 5` and verify it outputs a visual diagram
4. **Web Server Health**: Start server and verify `curl http://localhost:8080/api/v1/health` returns `{"status":"healthy"}`
5. **Web Interface**: Access `http://localhost:8080/` and verify the homepage loads with navigation links

### Lint and Format Code
```bash
# IMPORTANT: Lint before committing
export PATH=$PATH:$(go env GOPATH)/bin
make lint      # Takes ~15 seconds. NEVER CANCEL. Set timeout to 60+ seconds.

# Note: Some linting issues exist in cmd/postleitzahlen/ but are unrelated to core functionality
# Core siteswap package should pass all linting checks
```

## Repository Structure

### Core Library (`pkg/siteswap/`)
- **Parser**: `parser.go`, `grammar.peg` - Parses siteswap notation strings
- **Generator**: `generator.go` - Generates valid siteswap patterns 
- **States**: `states.go` - State transition logic and validation
- **Types**: `siteswap.go`, `vanilla.go`, `throw.go` - Core data structures
- **Diagrams**: `diagram.go` - ASCII state diagram generation
- **Tests**: `*_test.go` - Comprehensive test suite

### Applications
- **CLI**: `cmd/siteswap-cli/main.go` - Command-line interface
- **Server**: `cmd/server/main.go` - Web server and REST API
- **Web Interface**: `internal/` - HTML templates and web handlers

### Build Configuration
- **Makefile**: Main build commands (generate, build, test, lint, run)
- **go.mod**: Go 1.24.3, dependencies for web framework, parser generator
- **Dockerfile**: Multi-stage build for containerized deployment
- **CI**: `.github/workflows/ci.yml` - GitHub Actions pipeline

## Development Workflow

### Making Changes to Core Library
1. Edit files in `pkg/siteswap/`
2. **Always run tests**: `make test` 
3. **Always run linting**: `export PATH=$PATH:$(go env GOPATH)/bin && make lint`
4. **Test CLI functionality**: Run the validation scenarios above
5. **Test web server**: Start server and test API endpoints

### Making Changes to Grammar
1. Edit `pkg/siteswap/grammar.peg`
2. **Regenerate parser**: `make generate` (Takes ~20 seconds, NEVER CANCEL)
3. **Rebuild**: `make build`
4. **Test thoroughly**: Verify parsing of various siteswap patterns

### Making Changes to Templates  
1. Edit files in `internal/templates/`
2. **Regenerate templates**: `go tool templ generate`
3. **Test web interface**: Start server and verify UI changes

## Common Issues and Solutions

### Build Failures
- **"grammar.peg.go not found"**: Run `make generate` first
- **"templ not found"**: Install with `go install github.com/a-h/templ/cmd/templ@latest`
- **"golangci-lint not found"**: Install with the curl command shown above

### Test Failures
- Tests in `pkg/siteswap/` should always pass
- If core tests fail, check that `make generate` was run first
- Some test files use testdata - ensure these files are not modified

### Docker Issues
- Docker build may fail in environments with network restrictions
- Use pre-built image: `docker run -p 8080:8080 ghcr.io/gottschali/siteswap:latest`
- Local build: `make docker-build` (may take 5+ minutes, NEVER CANCEL)

## Key Commands Reference

```bash
# Essential build commands
make generate                    # Generate parser (20s, NEVER CANCEL)
make build                      # Build binaries (35s, NEVER CANCEL)  
make test                       # Run tests (10s, NEVER CANCEL)
make lint                       # Lint code (15s, NEVER CANCEL)
make run                        # Start web server (NEVER CANCEL)

# CLI examples
./bin/siteswap-cli help         # Show all commands
./bin/siteswap-cli generate -h -5    # Generate patterns
./bin/siteswap-cli info 531     # Analyze pattern
./bin/siteswap-cli diagram -n 3 -h 5 # Create diagram

# Development tools
go tool templ generate          # Generate templates (5s)
go test ./pkg/siteswap/         # Test core library only
go build ./...                  # Build all packages
```

## Project Goals
- **Core Library**: Parsing, validation, and generation of siteswap patterns
- **CLI Tool**: Command-line interface for pattern analysis and generation
- **Web API**: REST endpoints for programmatic access
- **Web Interface**: User-friendly HTML interface for interactive use
- **Extensibility**: Support for vanilla, sync, multiplex, and passing siteswaps

This toolkit enables developers to work with juggling patterns programmatically and provides both technical and user-friendly interfaces for exploring the mathematical beauty of siteswap notation.