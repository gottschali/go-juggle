# Build stage - siteswap library compiled to WebAssembly
FROM golang:1.25-alpine AS wasm-builder

WORKDIR /app

COPY go.mod go.sum ./
RUN go mod download

COPY pkg ./pkg
COPY internal ./internal
COPY cmd/wasm-siteswap ./cmd/wasm-siteswap

RUN mkdir -p /out && \
    GOOS=js GOARCH=wasm go build -ldflags="-s -w" -o /out/siteswap.wasm ./cmd/wasm-siteswap && \
    cp "$(go env GOROOT)/lib/wasm/wasm_exec.js" /out/wasm_exec.js

# Build stage - frontend
FROM node:22-alpine AS frontend-builder

ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable

WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY data ./
COPY frontend/package.json frontend/
COPY packages/*/package.json packages/

RUN pnpm install --frozen-lockfile

COPY . .

WORKDIR /app/frontend
ENV CI=true
RUN pnpm run build

# Build stage - backend
FROM golang:1.25-alpine AS builder

# Install build dependencies
RUN apk add --no-cache git

# Set working directory
WORKDIR /app

# Copy go mod files
COPY go.mod go.sum ./

# Download dependencies
RUN go mod download

# Copy source code
COPY . .

# Build the application
RUN CGO_ENABLED=0 GOOS=linux go build -a -installsuffix cgo -o bin/server ./cmd/server

# Copy the frontend build output
COPY --from=frontend-builder /app/static/app ./static/app

# Final stage
FROM alpine:latest

# Install ca-certificates for HTTPS requests and graphviz for dot command
RUN apk --no-cache add ca-certificates graphviz

# Create non-root user
RUN addgroup -g 1001 -S appgroup && \
    adduser -u 1001 -S appuser -G appgroup

WORKDIR /app

# Copy the binary from builder stage
COPY --from=builder /app/bin/server .
# Copy the static files
COPY --from=builder /app/static ./static

# Change ownership to non-root user
RUN chown -R appuser:appgroup /app

# Switch to non-root user
USER appuser

# Expose port
EXPOSE 8080

# Health check
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
    CMD wget --no-verbose --tries=1 --spider http://localhost:8080/api/v1/health || exit 1

# Run the application
CMD ["./server"]
