`player.html` here is build output (`make mcp-ui`, from `apps/mcp-ui`) and is
not committed. The Go binary embeds this directory; without the built file the
MCP resource serves a short notice instead of the player.
