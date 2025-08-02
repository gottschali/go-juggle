.PHONY: all lint build run test generate

all: generate lint build test

lint:
	golangci-lint run ./... --fix

generate: pkg/siteswap/grammar.peg
	go generate ./pkg/siteswap

build:
	mkdir -p bin
	go build -o bin/siteswap-cli ./cmd/siteswap-cli
	go build -o bin/server ./cmd/server

test:
	go test ./...

run:
	go run ./cmd/server