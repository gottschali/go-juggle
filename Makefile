.PHONY: all generate fmt lint build test test-slow cover cover-html e2e clean run dev vite serve frontend wasm install examples docker-build docker-run docker-push db-up sqlc sqlc-check sqlc-vet ts-types ts-types-check mcp-generate mcp-check mcp-ui hooks-install

WASM_DIR := apps/web/public/wasm
# The dev container's databases, a pair per git worktree (cmd/devdb). Only
# evaluated by the targets that use them.
DATABASE_URL ?= $(shell go run ./cmd/devdb url)
TEST_DATABASE_URL ?= $(shell go run ./cmd/devdb url --test)
PORT ?= 8080
MEDIA_DIR ?= ./local/media
# Pin sqlc in its own modfile to keep its parser dependencies out of go.mod.
# Bump it with:
# `go get -tool -modfile=tools/sqlc.mod github.com/sqlc-dev/sqlc/cmd/sqlc@<version>`.
SQLC := go tool -modfile=tools/sqlc.mod sqlc

all: generate lint build test e2e

generate: pkg/siteswap/grammar.peg
	go generate ./pkg/siteswap

fmt:
	golangci-lint fmt
	pnpm run format

lint: fmt
	golangci-lint run ./... --fix
	pnpm run lint

build: wasm
	mkdir -p bin
	go build -o bin/siteswap-cli ./cmd/siteswap-cli
	go build -o bin/server ./cmd/server
	go build -o bin/juggle-mcp ./cmd/mcp
	pnpm run typecheck

# The second run has int 32 bits wide, as it is in the wasm module (TinyGo),
# so the library cannot start to depend on it being 64.
test: wasm
	DATABASE_URL="$(TEST_DATABASE_URL)" go test ./...
	GOARCH=386 go test ./pkg/siteswap ./pkg/graph ./pkg/flow ./internal/siteswapsvc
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

e2e: wasm db-up
	cd apps/web && pnpm run test:e2e
	cd apps/web && DATABASE_URL="$(TEST_DATABASE_URL)" pnpm run test:e2e

# The server, on the dev database (started and migrated first). It serves the
# API and whatever frontend build is in static/app; `make serve` builds that
# first. `make run PORT=8123` picks another port, for a second worktree;
# `make run DATABASE_URL=` runs without Postgres, serving only the siteswap
# endpoints. The binary is run directly rather than through `go run`, so
# Ctrl-C (or killing make) stops the server itself and frees the port.
# Without the origin test, make would evaluate the default URL just to
# parse this line.
run: $(if $(filter file,$(origin DATABASE_URL)),db-up,$(if $(DATABASE_URL),db-up))
	mkdir -p bin
	go build -o bin/server ./cmd/server
	DATABASE_URL="$(DATABASE_URL)" PORT="$(PORT)" MEDIA_DIR="$(MEDIA_DIR)" exec bin/server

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
serve: frontend run

frontend: wasm
	pnpm install
	cd apps/web && pnpm run build
	$(MAKE) mcp-ui

# Compile the siteswap library to WebAssembly for the frontend, with TinyGo
# (doc/adr/0005-tinygo-for-the-wasm-module.md), which scripts/tinygo.sh installs
# on first use. The artifacts land in apps/web/public/ so Vite serves them in
# dev and copies them into the production build. TinyGo's stacks do not grow, and
# the searches recurse as deep as a pattern is long, so 512KB is enough for the
# longest pattern the prime search can be asked for.
#
# The build takes the better part of a minute, so it runs only when a file it
# is built from changed (`make -B wasm` forces it). WASM_SRC is the packages
# cmd/wasm-siteswap imports; widen it when it imports another internal one.
WASM_SRC = $(shell find pkg internal/siteswapsvc cmd/wasm-siteswap -name '*.go' ! -name '*_test.go') \
	go.mod go.sum scripts/tinygo.sh

wasm: $(WASM_DIR)/siteswap.wasm

$(WASM_DIR)/siteswap.wasm: $(WASM_SRC)
	mkdir -p $(WASM_DIR)
	scripts/tinygo.sh build -target=wasm -no-debug -opt=2 -stack-size=512KB -o $@.tmp ./cmd/wasm-siteswap
	cp -f "$$(scripts/tinygo.sh env TINYGOROOT)/targets/wasm_exec.js" $(WASM_DIR)/wasm_exec.js
	chmod u+w $(WASM_DIR)/wasm_exec.js
	mv $@.tmp $@

install:
	go install ./cmd/siteswap-cli

# Opt-in: git doesn't version hooks, so this has to be run once per
# clone/worktree. Hooks live under the main repo's git dir, not a linked
# worktree's, hence resolving the path via git rather than assuming .git/.
# Same for the blame config: git won't read .git-blame-ignore-revs unless
# the clone points at it (GitHub's blame picks it up on its own).
hooks-install:
	cp scripts/hooks/pre-push "$$(git rev-parse --git-path hooks)/pre-push"
	chmod +x "$$(git rev-parse --git-path hooks)/pre-push"
	git config blame.ignoreRevsFile .git-blame-ignore-revs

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

sqlc:
	$(SQLC) generate

# Local CEL lint rules declared in sqlc.yaml. Runs fully offline against the query files
sqlc-vet:
	$(SQLC) vet

# Regenerates in place and asks git whether anything changed. The rm
# catches a stale file sqlc wouldn't delete on its own (a .sql.go left
# behind after its .sql query file is removed). internal/db/gen is never
# edited by hand, so regenerating it loses nothing; a check before the
# change is committed fails, which is the point.
sqlc-check:
	rm -rf internal/db/gen
	$(SQLC) generate
	@if [ -n "$$(git status --porcelain -- internal/db/gen)" ]; then \
		git status --short -- internal/db/gen >&2; \
		echo "internal/db/gen is out of date with the schema/queries." >&2; \
		echo "Run 'make sqlc' and commit the regenerated files." >&2; \
		exit 1; \
	fi

# Frontend API types, generated from the server's own OpenAPI spec so a
# response-shape change fails the frontend build instead of silently
# drifting from apps/web/src/api/types.ts's hand-maintained view of it.
# cmd/openapi builds the spec with dbgen.New(nil): building it only walks
# route registration/reflection, never executes a query, so this needs no
# live Postgres.
# openapi-typescript lives in its own workspace package, tools/api-types,
# beside the typescript 6 it prints its output with (ts.factory, which
# typescript 7 no longer exports).
# `set -e` is what makes a failed generation fail the target: without it the
# recipe's exit status is `rm`'s, and ts-types-check below sees an unchanged
# schema.ts and passes.
ts-types:
	@set -e; \
	tmp="$$(mktemp)"; \
	trap 'rm -f "$$tmp"' EXIT; \
	go run ./cmd/openapi > "$$tmp"; \
	pnpm --filter @gojuggle/api-types exec openapi-typescript "$$tmp" -o "$(CURDIR)/apps/web/src/api/schema.ts"

# Unlike sqlc-check, this restores schema.ts either way, since the pre-push
# hook runs it in a working tree that may hold uncommitted changes; the trap
# also keeps a generation that dies halfway from leaving a truncated file.
ts-types-check:
	@set -e; \
	tmp="$$(mktemp -d)"; \
	cp apps/web/src/api/schema.ts "$$tmp/before.ts"; \
	trap 'cp "$$tmp/before.ts" apps/web/src/api/schema.ts; rm -rf "$$tmp"' EXIT; \
	$(MAKE) ts-types >/dev/null; \
	if ! diff -u "$$tmp/before.ts" apps/web/src/api/schema.ts >"$$tmp/diff.log"; then \
		echo "apps/web/src/api/schema.ts is out of date with the server's OpenAPI spec." >&2; \
		echo "Run 'make ts-types' and commit the regenerated file." >&2; \
		cat "$$tmp/diff.log" >&2; \
		exit 1; \
	fi

# Build the single-file interactive pattern player embedded into the Go MCP server.
mcp-ui:
	pnpm --filter @gojuggle/mcp-ui run build

# Curated OpenAPI 3.1 spec + generated MCP tool definitions (cmd/mcpgen).
# Keeping both in sync with the server's OpenAPI routes avoids schema drift.
mcp-generate:
	@set -e; \
	tmp="$$(mktemp)"; \
	trap 'rm -f "$$tmp"' EXIT; \
	go run ./cmd/openapi -mcp > "$$tmp"; \
	cp "$$tmp" internal/mcp/openapi-mcp.json; \
	go run ./cmd/mcpgen -spec "$$tmp" -out internal/mcp/tools_gen.go

mcp-check:
	@set -e; \
	tmp="$$(mktemp -d)"; \
	cp internal/mcp/openapi-mcp.json "$$tmp/before.json"; \
	cp internal/mcp/tools_gen.go "$$tmp/before.go"; \
	trap 'cp "$$tmp/before.json" internal/mcp/openapi-mcp.json; cp "$$tmp/before.go" internal/mcp/tools_gen.go; rm -rf "$$tmp"' EXIT; \
	$(MAKE) mcp-generate >/dev/null; \
	if ! diff -u "$$tmp/before.json" internal/mcp/openapi-mcp.json >"$$tmp/diff.log" || ! diff -u "$$tmp/before.go" internal/mcp/tools_gen.go >>"$$tmp/diff.log"; then \
		echo "internal/mcp/openapi-mcp.json or internal/mcp/tools_gen.go is out of date with the server's OpenAPI spec." >&2; \
		echo "Run 'make mcp-generate' and commit the regenerated files." >&2; \
		cat "$$tmp/diff.log" >&2; \
		exit 1; \
	fi

# Docker targets
docker-build:
	docker build -t go-juggle:latest .

docker-run: docker-build
	docker run -p 8080:8080 go-juggle:latest

# not really needed since the CI builds and pushes it
docker-push:
	docker push ghcr.io/gottschali/go-juggle:latest
