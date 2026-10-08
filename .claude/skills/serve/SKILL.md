---
name: serve
description: Start or stop the built go-juggle app (Go server serving static/app) for manual or agent-driven verification. Use when a change needs to be exercised against the real production-style server rather than the Vite dev server.
---

# Serve the built go-juggle app

Start (builds wasm + frontend only when their outputs are missing):

```sh
.claude/skills/serve/scripts/start.sh [PORT] [--rebuild]
```

Stop:

```sh
.claude/skills/serve/scripts/stop.sh [PORT]
```

- Default port is 8080; pass a different port to run several worktrees side
  by side. Logs land in `/tmp/go-juggle-server-<port>.log`.
- Pass `--rebuild` after changing frontend or wasm code - the start script
  only builds when `apps/web/public/wasm/siteswap.wasm` or
  `static/app/index.html` are missing, it does not detect staleness.
- This is the production-style topology (Go server serving the built SPA,
  service worker active). For iterating on frontend code use the Vite dev
  server instead (`cd apps/web && pnpm dev`, proxies /api to :8080).
- The start script is idempotent: if a healthy server already holds the
  port's pidfile it just prints the URL.
