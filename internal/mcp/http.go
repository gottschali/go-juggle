package mcp

import (
	"net/http"

	"github.com/modelcontextprotocol/go-sdk/mcp"
)

// NewHTTPHandler returns a Streamable HTTP handler for the Go Juggle MCP
// server. Stateless mode avoids session loss across deploys/restarts while
// supporting standard MCP HTTP clients and forwarding per-request Authorization
// headers. DNS-rebinding (localhost) protection stays on unless
// opts.DisableLocalhostProtection is set, which only the hosted endpoint,
// behind a proxy and Bearer-only auth, should do.
func NewHTTPHandler(apiHandler http.Handler, opts Options) http.Handler {
	srv := NewServer(apiHandler, opts)
	return mcp.NewStreamableHTTPHandler(func(*http.Request) *mcp.Server {
		return srv
	}, &mcp.StreamableHTTPOptions{
		Stateless:                  true,
		JSONResponse:               true,
		Logger:                     opts.Logger,
		DisableLocalhostProtection: opts.DisableLocalhostProtection,
	})
}
