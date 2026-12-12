// Package mcp implements the Go Juggle MCP server: tools generated from the
// curated OpenAPI spec plus the interactive pattern player.
package mcp

import "embed"

// uiFS holds the built player (ui/player.html, written by `make mcp-ui` and
// not committed) next to a README that keeps the directory embeddable when the
// player has not been built.
//
//go:embed ui
var uiFS embed.FS

const playerFallbackHTML = `<!doctype html><meta charset="utf-8"><title>Go Juggle Pattern Player</title>` +
	`<p>The Go Juggle Pattern Player is not built into this binary. ` +
	`Run <code>make mcp-ui</code> and rebuild. Patterns are still on https://juggle.ch.</p>`

// playerHTML is the single-file player, or a notice when it was not built.
func playerHTML() string {
	b, err := uiFS.ReadFile("ui/player.html")
	if err != nil || len(b) == 0 {
		return playerFallbackHTML
	}
	return string(b)
}
