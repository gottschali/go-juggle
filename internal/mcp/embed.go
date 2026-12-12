// Package mcp implements the Go Juggle MCP server: tools generated from the
// curated OpenAPI spec plus the interactive pattern player.
package mcp

import _ "embed"

//go:embed ui/player.html
var playerHTML string
