# ADR 0005: TinyGo for WebAssembly

Accepted · 2026-11-06

Use TinyGo for the browser and standard Go for the server and CLI.
In the original comparison TinyGo reduced the compressed module from
1.32 MiB to 0.49 MiB and sped up prime searches.

Keep server dependencies out of the shared `internal/siteswapsvc` package.
Use `-opt=2` for search speed and a 512 KiB stack because deep recursive
searches can exhaust TinyGo's fixed stack.
