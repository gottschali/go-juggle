.PHONY: all setup go-tools fmt lint lint-go lint-web build clean install examples
.PHONY: test test-go test-386 test-web test-slow cover cover-html e2e
.PHONY: run dev vite serve frontend wasm db-up mcp-ui
.PHONY: generate generate-check grammar sqlc sqlc-check sqlc-vet ts-types ts-types-check mcp-generate mcp-check
.PHONY: docker-build docker-run docker-push

WASM_DIR := apps/web/public/wasm
# The dev container's databases, a pair per git worktree (cmd/devdb). Only
# evaluated by the targets that use them.
DATABASE_URL ?= $(shell go run ./cmd/devdb url)
TEST_DATABASE_URL ?= $(shell go run ./cmd/devdb url --test)
PORT ?= 8080
MEDIA_DIR ?= ./local/media
# Keep tool dependencies out of the application and independent of each other.
GOLANGCI_LINT := go tool -modfile=tools/golangci-lint.mod golangci-lint
SQLC := go tool -modfile=tools/sqlc.mod sqlc

all: grammar lint build test e2e

grammar: pkg/siteswap/grammar.peg
	go generate ./pkg/siteswap

setup: go-tools
	go mod download
	pnpm install --frozen-lockfile --prefer-offline

# Optional warm-up before working offline. Go shares its caches across worktrees.
go-tools:
	$(GOLANGCI_LINT) version
	$(SQLC) version

fmt:
	$(GOLANGCI_LINT) fmt
	pnpm run format

# Keep lint's automatic fixes. The individual checks leave sources alone.
lint:
	pnpm run format
	$(GOLANGCI_LINT) run ./... --fix
	pnpm run lint

lint-go:
	$(GOLANGCI_LINT) run ./...

lint-web:
	pnpm run lint

build: wasm
	mkdir -p bin
	go build -o bin/siteswap-cli ./cmd/siteswap-cli
	go build -o bin/server ./cmd/server
	go build -o bin/juggle-mcp ./cmd/mcp
	pnpm run typecheck

test: test-go test-386 test-web

test-go:
	DATABASE_URL="$(TEST_DATABASE_URL)" go test ./...

# Match TinyGo's 32-bit int width.
test-386:
	GOARCH=386 go test ./pkg/siteswap ./pkg/graph ./pkg/flow ./internal/siteswapsvc

test-web: wasm
	pnpm run test

# The prime search's exhaustive cross-checks, which test and CI skip; run
# them when changing the search.
test-slow:
	SLOW_TESTS=1 go test ./pkg/siteswap

cover:
	go test -covermode=set -coverpkg=./pkg/...,./internal/... -coverprofile=cover.out ./...
	go tool cover -func=cover.out | tail -n 1

cover-html: cover
	go tool cover -html=cover.out -o coverage.html
	@echo "Wrote coverage.html"

clean:
	rm -rf bin coverage.html cover.out

# Against the built app (static/app, built here), served by the Go server.
e2e: wasm
ifeq ($(origin TEST_DATABASE_URL),file)
e2e: db-up
endif

e2e:
	cd apps/web && pnpm run build
	cd apps/web && DATABASE_URL= pnpm run test:e2e
	cd apps/web && DATABASE_URL="$(TEST_DATABASE_URL)" pnpm run test:e2e

# The server, on the dev database (started and migrated first). It serves the
# API and whatever frontend build is in static/app; `make serve` builds that
# first. `make run PORT=8123` picks another port, for a second worktree;
# `make run DATABASE_URL=` runs without Postgres, serving only the siteswap
# endpoints. The binary is run directly rather than through `go run`, so
# Ctrl-C (or killing make) stops the server itself and frees the port.
# Inspect the unexpanded default so unrelated targets never invoke devdb.
ifneq ($(value DATABASE_URL),)
run: db-up
endif

run:
	mkdir -p bin
	go build -o bin/server ./cmd/server
	DATABASE_URL="$(DATABASE_URL)" PORT="$(PORT)" MEDIA_DIR="$(MEDIA_DIR)" GOJUGGLE_DEV="$${GOJUGGLE_DEV:-1}" exec bin/server

# Day-to-day development: the server on this worktree's database (`make run`)
# and the Vite dev server with hot reload, side by side; Ctrl-C stops both.
# Builds no production frontend, and the wasm module only when its sources
# changed. Open the URL Vite prints (5173, or the next free port). A second
# worktree at the same time takes another server port: `make dev PORT=8123`.
dev: wasm
	pnpm install
	$(MAKE) -j2 run vite

# The Vite dev server alone, proxying /api to the server on PORT.
vite:
	cd apps/web && VITE_BACKEND_PORT="$(PORT)" pnpm run dev

# The app as it is deployed: the frontend built fresh, served by the Go
# server. For checking a production build; `make dev` for working on it.
serve: export GOJUGGLE_DEV = 0
serve: frontend run

frontend: wasm
	pnpm install
	cd apps/web && pnpm run build && pnpm run precompress
	$(MAKE) mcp-ui

# Compile the siteswap library to WebAssembly for the frontend, with TinyGo
# (doc/adr/0005-tinygo-for-the-wasm-module.md), which scripts/tinygo.sh installs
# on first use. The artifacts land in apps/web/public/ so Vite serves them in
# dev and copies them into the production build. The flags are in
# scripts/build-wasm.sh.
wasm:
	scripts/build-wasm.sh $(WASM_DIR)

install:
	go install ./cmd/siteswap-cli

examples:
	go run ./cmd/postleitzahlen
	go run ./cmd/siteswap-cli states graph -H 5 -n 3 | dot -Tsvg -o assets/dot_3p5h.svg
	go run ./cmd/siteswap-cli states graph -H 5 -n 3 | circo -Tsvg -o assets/circo_3p5h.svg
	go run ./cmd/siteswap-cli states graph -H 5 -n 3 | sfdp -Tsvg -o assets/sfdp_3p5h.svg
	go run ./cmd/siteswap-cli states graph 741 | dot -Tsvg -o assets/graph_741.svg

# Database (local dev). cmd/devdb runs Postgres in a docker or podman
# container; `go run ./cmd/devdb --help` lists everything it can do.
db-up:
	go run ./cmd/devdb up

generate: sqlc ts-types mcp-generate
generate-check: sqlc-check ts-types-check mcp-check

sqlc:
	$(SQLC) generate

sqlc-vet:
	$(SQLC) vet

# Generate against the same inputs in an empty tree to catch stale files too.
sqlc-check:
	@set -e; \
	tmp=$$(mktemp -d); trap 'rm -rf "$$tmp"' EXIT; \
	cp sqlc.yaml "$$tmp/"; \
	mkdir -p "$$tmp/internal/db"; \
	ln -s "$(CURDIR)/internal/db/migrations" "$(CURDIR)/internal/db/queries" "$$tmp/internal/db/"; \
	$(SQLC) generate -f "$$tmp/sqlc.yaml"; \
	diff -ru internal/db/gen "$$tmp/internal/db/gen"

# Frontend API types, generated from the server's own OpenAPI spec so a
# response-shape change fails the frontend build instead of silently
# drifting from apps/web/src/api/types.ts's hand-maintained view of it.
# cmd/openapi builds the spec with dbgen.New(nil): building it only walks
# route registration/reflection, never executes a query, so this needs no
# live Postgres.
# openapi-typescript lives in its own workspace package, tools/api-types,
# beside the typescript 6 it prints its output with (ts.factory, which
# typescript 7 no longer exports).
SCHEMA_OUT := $(CURDIR)/apps/web/src/api/schema.ts
ts-types:
	@set -e; \
	tmp="$$(mktemp)"; \
	trap 'rm -f "$$tmp"' EXIT; \
	go run ./cmd/openapi > "$$tmp"; \
	pnpm --filter @gojuggle/api-types exec openapi-typescript "$$tmp" -o "$(SCHEMA_OUT)"

ts-types-check:
	@set -e; \
	tmp=$$(mktemp -d); trap 'rm -rf "$$tmp"' EXIT; \
	$(MAKE) ts-types SCHEMA_OUT="$$tmp/schema.ts" >/dev/null; \
	diff -u "$(SCHEMA_OUT)" "$$tmp/schema.ts"

# Build the single-file interactive pattern player embedded into the Go MCP server.
mcp-ui:
	pnpm --filter @gojuggle/mcp-ui run build

# Curated OpenAPI 3.1 spec + generated MCP tool definitions (cmd/mcpgen).
# Keeping both in sync with the server's OpenAPI routes avoids schema drift.
MCP_OUT := internal/mcp
mcp-generate:
	@set -e; \
	tmp=$$(mktemp); trap 'rm -f "$$tmp"' EXIT; \
	go run ./cmd/openapi -mcp > "$$tmp"; \
	go run ./cmd/mcpgen -spec "$$tmp" -out "$(MCP_OUT)/tools_gen.go"; \
	cp "$$tmp" "$(MCP_OUT)/openapi-mcp.json"

mcp-check:
	@set -e; \
	tmp=$$(mktemp -d); trap 'rm -rf "$$tmp"' EXIT; \
	$(MAKE) mcp-generate MCP_OUT="$$tmp" >/dev/null; \
	diff -u "$(MCP_OUT)/openapi-mcp.json" "$$tmp/openapi-mcp.json"; \
	diff -u "$(MCP_OUT)/tools_gen.go" "$$tmp/tools_gen.go"

# Docker targets
docker-build:
	docker build -t go-juggle:latest .

docker-run: docker-build
	docker run -p 8080:8080 go-juggle:latest

# not really needed since the CI builds and pushes it
docker-push:
	docker tag go-juggle:latest ghcr.io/gottschali/go-juggle:latest
	docker push ghcr.io/gottschali/go-juggle:latest
