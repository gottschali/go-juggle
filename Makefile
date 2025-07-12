.PHONY: lint build run

lint:
	golangci-lint run ./... --fix

build:
	go build ./...

test:
	go test ./...

run:
	go run ./cmd/server