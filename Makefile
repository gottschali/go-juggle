.PHONY: all generate fmt lint build test cover cover-html e2e e2e-db clean run dev frontend wasm install examples docker-build docker-run docker-push db-up db-down db-migrate db-rollback db-redo db-status db-reset db-psql db-destroy seed test-db sqlc sqlc-check sqlc-vet ts-types ts-types-check bin/sqlc hooks-install docs docs-diff bin/tbls

WASM_DIR := apps/web/public/wasm
DATABASE_URL ?= postgres://juggle:juggle@localhost:5432/juggle?sslmode=disable
TEST_DATABASE_URL ?= postgres://juggle:juggle@localhost:5432/juggle_test?sslmode=disable
SQLC_VERSION := v1.31.1
TBLS_VERSION := v1.95.0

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
	pnpm run typecheck

test: wasm
	go test ./...
	pnpm run test

cover:
	go test -covermode=set -coverprofile=cover.out ./pkg/siteswap/...
	go tool cover -func=cover.out | tail -n 1

cover-html: cover
	go tool cover -html=cover.out -o coverage.html
	@echo "Wrote coverage.html"

clean:
	rm -rf bin coverage.html cover.out
 
e2e: wasm
	cd apps/web && pnpm run test:e2e

# e2e with a database behind the server, the way CI's e2e job runs it: the
# auth and trick routes exist, so /auth/me answers "not logged in" instead of
# 404. Playwright passes its own environment on to the server it boots.
e2e-db: wasm
	cd apps/web && DATABASE_URL="$(TEST_DATABASE_URL)" pnpm run test:e2e

run:
	go run ./cmd/server

dev:
	go tool air -c .air.toml

frontend: wasm
	pnpm install
	cd apps/web && pnpm run build

# Compile the siteswap library to WebAssembly for the frontend.
# The artifacts land in apps/web/public/ so Vite serves them in dev
# and copies them into the production build.
wasm:
	mkdir -p $(WASM_DIR)
	GOOS=js GOARCH=wasm go build -ldflags="-s -w" -o $(WASM_DIR)/siteswap.wasm ./cmd/wasm-siteswap
	cp -f "$$(go env GOROOT)/lib/wasm/wasm_exec.js" $(WASM_DIR)/wasm_exec.js
	chmod u+w $(WASM_DIR)/wasm_exec.js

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
DEVDB := go run ./cmd/devdb

db-up:
	$(DEVDB) up

db-down:
	$(DEVDB) down

db-migrate:
	$(DEVDB) migrate

db-rollback:
	$(DEVDB) rollback

db-redo:
	$(DEVDB) redo

db-status:
	$(DEVDB) status

db-reset:
	$(DEVDB) reset

db-psql:
	$(DEVDB) psql

db-destroy:
	$(DEVDB) destroy

seed:
	$(DEVDB) seed

# Go tests including the Postgres-backed ones. Each test gets a database of
# its own (internal/db/dbtest), created from the container's test database
# and dropped after, so they don't litter the dev data.
test-db:
	DATABASE_URL="$(TEST_DATABASE_URL)" go test ./...

# sqlc is not go-tool-managed: its dependency tree (TiDB's SQL parser, wazero,
# pg_query_go) is heavy enough that adding it to go.mod forces an unrelated Go
# version bump. Install it as a pinned standalone binary instead.
#
# bin/sqlc is deliberately not a plain file target: make only tracks its
# mtime, so bumping SQLC_VERSION wouldn't trigger a reinstall on its own.
bin/sqlc:
	@mkdir -p bin
	@if [ ! -x bin/sqlc ] || [ "$$(bin/sqlc version 2>/dev/null)" != "$(SQLC_VERSION)" ]; then \
		GOBIN=$(CURDIR)/bin go install github.com/sqlc-dev/sqlc/cmd/sqlc@$(SQLC_VERSION); \
	fi

sqlc: bin/sqlc
	./bin/sqlc generate

# Local CEL lint rules declared in sqlc.yaml (no SELECT *, no WHERE-less
# UPDATE/DELETE). Runs fully offline against the query files, no sqlc Cloud
# account needed.
sqlc-vet: bin/sqlc
	./bin/sqlc vet

# Regenerates into a scratch copy (not the real internal/db/gen) so stale
# files sqlc wouldn't otherwise delete on its own (e.g. a .sql.go left
# behind after its .sql query file is removed) show up as a diff too. Pure
# filesystem operations, no git commands, so it can't clobber whatever is
# staged/unstaged in the working tree.
sqlc-check: bin/sqlc
	@tmp="$$(mktemp -d)"; \
	cp -r internal/db/gen "$$tmp/before"; \
	rm -rf internal/db/gen; \
	./bin/sqlc generate >/dev/null; \
	cp -r internal/db/gen "$$tmp/after"; \
	rm -rf internal/db/gen; \
	mv "$$tmp/before" internal/db/gen; \
	if diff -rq "$$tmp/after" internal/db/gen >"$$tmp/diff.log" 2>&1; then \
		rm -rf "$$tmp"; \
	else \
		echo "internal/db/gen is out of date with the schema/queries." >&2; \
		echo "Run 'make sqlc' and commit the regenerated files." >&2; \
		cat "$$tmp/diff.log" >&2; \
		rm -rf "$$tmp"; \
		exit 1; \
	fi

# tbls (#88): schema docs generated straight from a live, migrated
# database, so they can't drift from what sqlc sees. Released as a
# standalone binary (its dependency tree pulls in drivers for every
# database it supports -- BigQuery, Snowflake, MongoDB, ... -- `go install`
# would be both slow and overkill), fetched the same pinned-version way as
# bin/sqlc.
bin/tbls:
	@mkdir -p bin
	@if [ ! -x bin/tbls ] || [ "$$(bin/tbls version 2>/dev/null)" != "$(TBLS_VERSION:v%=%)" ]; then \
		tmp="$$(mktemp -d)"; \
		curl -sL "https://github.com/k1LoW/tbls/releases/download/$(TBLS_VERSION)/tbls_$(TBLS_VERSION)_linux_amd64.tar.gz" -o "$$tmp/tbls.tar.gz"; \
		tar -xzf "$$tmp/tbls.tar.gz" -C "$$tmp" tbls; \
		mv "$$tmp/tbls" bin/tbls; \
		chmod +x bin/tbls; \
		rm -rf "$$tmp"; \
	fi

# Requires a migrated DB (`make db-up`) reachable at
# DATABASE_URL -- dev-only for now, no CI gate. Needs Graphviz's `dot` on
# PATH for the ER diagram images.
docs: bin/tbls
	DATABASE_URL="$(DATABASE_URL)" ./bin/tbls doc --rm-dist

docs-diff: bin/tbls
	DATABASE_URL="$(DATABASE_URL)" ./bin/tbls diff

# Frontend API types, generated from the server's own OpenAPI spec so a
# response-shape change fails the frontend build instead of silently
# drifting from apps/web/src/api/types.ts's hand-maintained view of it.
# cmd/openapi builds the spec with dbgen.New(nil): building it only walks
# route registration/reflection, never executes a query, so this needs no
# live Postgres.
# openapi-typescript is a root devDependency, not apps/web's, so `pnpm exec`
# runs it beside the typescript ~6.0.3 pinned there: it prints its output with
# the TypeScript compiler API (ts.factory), which typescript 7 -- the native
# rewrite the workspace packages typecheck with -- no longer exports.
# `set -e` is what makes a failed generation fail the target: without it the
# recipe's exit status is `rm`'s, and ts-types-check below sees an unchanged
# schema.ts and passes.
ts-types:
	@set -e; \
	tmp="$$(mktemp)"; \
	trap 'rm -f "$$tmp"' EXIT; \
	go run ./cmd/openapi > "$$tmp"; \
	pnpm exec openapi-typescript "$$tmp" -o apps/web/src/api/schema.ts

# Same restore-either-way approach as sqlc-check, here with a trap so a
# generation that dies halfway does not leave a truncated schema.ts behind.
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

# Docker targets
docker-build:
	docker build -t siteswap:latest .

docker-run: docker-build
	docker run -p 8080:8080 siteswap:latest

docker-push:
	docker push ghcr.io/gottschali/siteswap:latest
