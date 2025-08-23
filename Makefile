.PHONY: all lint build run dev test generate docker-build docker-run docker-push install examples

all: generate lint build test


generate: pkg/siteswap/grammar.peg
	go generate ./pkg/siteswap

lint:
	golangci-lint run ./... --fix

build:
	mkdir -p bin
	go build -o bin/siteswap-cli ./cmd/siteswap-cli
	go build -o bin/server ./cmd/server

install:
	go install ./cmd/siteswap-cli

examples:
	go run ./cmd/postleitzahlen
	go run ./cmd/siteswap-cli states graph -H 5 -n 3 | dot -Tsvg -o assets/dot_3p5h.svg
	go run ./cmd/siteswap-cli states graph -H 5 -n 3 | circo -Tsvg -o assets/circo_3p5h.svg
	go run ./cmd/siteswap-cli states graph -H 5 -n 3 | sfdp -Tsvg -o assets/sfdp_3p5h.svg
	go run ./cmd/siteswap-cli states graph 741 | dot -Tsvg -o assets/graph_741.svg

test:
	go test ./...

run:
	go tool templ generate
	go run ./cmd/server

dev:
	go tool templ generate
	go run github.com/air-verse/air@latest

# Docker targets
docker-build:
	docker build -t siteswap:latest .

docker-run: docker-build
	docker run -p 8080:8080 siteswap:latest

docker-push:
	docker push ghcr.io/gottschali/siteswap:latest