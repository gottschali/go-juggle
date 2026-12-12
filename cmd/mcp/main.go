// Command mcp runs the Go Juggle MCP server over stdio (for local MCP clients
// such as Claude Desktop or Cursor) or Streamable HTTP, proxying API calls to
// JUGGLE_API_URL (default https://juggle.ch/api/v1).
package main

import (
	"context"
	"flag"
	"log"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	mcpserver "github.com/gottschali/go-juggle/internal/mcp"
	"github.com/modelcontextprotocol/go-sdk/mcp"
)

func main() {
	transport := flag.String("transport", "stdio", "transport mode: stdio or http")
	addr := flag.String("addr", ":8090", "listen address when -transport=http")
	apiURL := flag.String("api-url", envOr("JUGGLE_API_URL", "https://juggle.ch/api/v1"), "Go Juggle API v1 base URL")
	publicURL := flag.String("public-url", envOr("PUBLIC_URL", "https://juggle.ch"), "Go Juggle public web base URL for deep links")
	flag.Parse()

	logger := slog.New(slog.NewTextHandler(os.Stderr, nil))
	opts := mcpserver.Options{
		APIBaseURL:    *apiURL,
		PublicBaseURL: *publicURL,
		DefaultToken:  os.Getenv("JUGGLE_API_TOKEN"),
		Logger:        logger,
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	switch *transport {
	case "stdio":
		srv := mcpserver.NewServer(nil, opts)
		if err := srv.Run(ctx, &mcp.StdioTransport{}); err != nil {
			log.Fatalf("mcp stdio server: %v", err)
		}
	case "http":
		if opts.DefaultToken != "" {
			// Every caller would act as the token's owner.
			logger.Warn("ignoring JUGGLE_API_TOKEN in http mode; callers must send their own Authorization header")
			opts.DefaultToken = ""
		}
		mux := http.NewServeMux()
		mux.Handle("/mcp", mcpserver.NewHTTPHandler(nil, opts))
		srv := &http.Server{
			Addr:              *addr,
			Handler:           mux,
			ReadHeaderTimeout: 10 * time.Second,
			ReadTimeout:       30 * time.Second,
			WriteTimeout:      60 * time.Second,
			IdleTimeout:       120 * time.Second,
		}
		logger.Info("listening for MCP Streamable HTTP", "addr", *addr, "api", *apiURL)
		go func() {
			<-ctx.Done()
			shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
			defer cancel()
			_ = srv.Shutdown(shutdownCtx)
		}()
		if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Fatalf("mcp http server: %v", err)
		}
	default:
		log.Fatalf("unknown -transport %q (expected stdio or http)", *transport)
	}
}

func envOr(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
