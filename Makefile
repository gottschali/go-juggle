.PHONY: all generate fmt lint build test cover cover-html e2e run dev frontend install examples docker-build docker-run docker-push

all: generate lint build test e2e

generate: pkg/siteswap/grammar.peg
	go generate ./pkg/siteswap

fmt:
	golangci-lint fmt

lint: fmt
	golangci-lint run ./... --fix
	cd frontend && pnpm run lint

build:
	mkdir -p bin
	go build -o bin/siteswap-cli ./cmd/siteswap-cli
	go build -o bin/server ./cmd/server
	cd frontend && pnpm tsc -b

test:
	go test ./...
	cd frontend && pnpm run test

cover:
	go test -covermode=atomic -coverprofile=cover.out ./pkg/siteswap/...
	go tool cover -func=cover.out | tail -n 1

cover-html: cover
	go tool cover -html=cover.out -o coverage.html
	@echo "Wrote coverage.html"

e2e:
	cd frontend && pnpm run test:e2e

run:
	go run ./cmd/server

dev:
	go tool air -c .air.toml

frontend:
	cd frontend && pnpm install && pnpm run build

install:
	go install ./cmd/siteswap-cli

examples:
	go run ./cmd/postleitzahlen
	go run ./cmd/siteswap-cli states graph -H 5 -n 3 | dot -Tsvg -o assets/dot_3p5h.svg
	go run ./cmd/siteswap-cli states graph -H 5 -n 3 | circo -Tsvg -o assets/circo_3p5h.svg
	go run ./cmd/siteswap-cli states graph -H 5 -n 3 | sfdp -Tsvg -o assets/sfdp_3p5h.svg
	go run ./cmd/siteswap-cli states graph 741 | dot -Tsvg -o assets/graph_741.svg

# Docker targets
docker-build:
	docker build -t siteswap:latest .

docker-run: docker-build
	docker run -p 8080:8080 siteswap:latest

docker-push:
	docker push ghcr.io/gottschali/siteswap:latest
