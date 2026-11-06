# Build stage - siteswap library compiled to WebAssembly
FROM golang:1.26-alpine AS wasm-builder
WORKDIR /app
COPY go.mod go.sum ./
RUN go mod download
COPY pkg ./pkg
COPY internal ./internal
COPY cmd/wasm-siteswap ./cmd/wasm-siteswap
RUN mkdir -p /out && \
    GOOS=js GOARCH=wasm go build -ldflags="-s -w" -o /out/siteswap.wasm ./cmd/wasm-siteswap && \
    cp "$(go env GOROOT)/lib/wasm/wasm_exec.js" /out/wasm_exec.js
# Build stage - web app
FROM node:22-alpine AS frontend-builder
# The build's identity, shown in the app's sidebar. .git isn't in the build
# context, so CI passes these in (see .github/workflows/ci.yml).
ARG APP_VERSION=""
ARG GIT_SHA=""
ENV APP_VERSION=$APP_VERSION GIT_SHA=$GIT_SHA
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages ./packages
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile
COPY apps/web ./apps/web
# `tsc -b` typechecks the tests too, and some import the built-in data
# (src/lib/builtinAnimations.test.ts), which lives outside the web app.
COPY internal/builtin/data ./internal/builtin/data
COPY --from=wasm-builder /out ./apps/web/public/wasm
WORKDIR /app/apps/web
ENV CI=true
RUN pnpm run build
# Build stage - backend
FROM golang:1.26-alpine AS builder
RUN apk add --no-cache git
WORKDIR /app
COPY go.mod go.sum ./
RUN go mod download
COPY cmd ./cmd
COPY internal ./internal
COPY pkg ./pkg
COPY static ./static
RUN CGO_ENABLED=0 GOOS=linux go build -a -installsuffix cgo -o bin/server ./cmd/server
COPY --from=frontend-builder /app/static/app ./static/app
# Final stage
FROM alpine:latest
# Install ca-certificates for HTTPS requests and graphviz for dot command
RUN apk --no-cache add ca-certificates graphviz
RUN addgroup -g 1001 -S appgroup && \
    adduser -u 1001 -S appuser -G appgroup
WORKDIR /app
COPY --from=builder /app/bin/server .
COPY --from=builder /app/static ./static
COPY --from=wasm-builder /out ./static/app/wasm
RUN chown -R appuser:appgroup /app
USER appuser
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
    CMD wget --no-verbose --tries=1 --spider http://localhost:8080/api/v1/health || exit 1
CMD ["./server"]
