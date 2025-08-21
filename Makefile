.PHONY: all lint build run dev test generate docker-build docker-run docker-push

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