.PHONY: all lint build run test generate

all: generate lint build test

lint:
	golangci-lint run ./... --fix

generate: pkg/siteswap/grammar.peg
	go generate ./pkg/siteswap

build:
	go build ./...

test:
	go test ./...

run:
	go run ./cmd/server