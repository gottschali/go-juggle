# ADR 0016: Passkeys and passwords

Proposed · 2026-12-23 · #543

Discoverable passkeys identify accounts by stable user ID. Keep passwords
for CLI and MCP clients and admin recovery. Prevent removal of the last
sign-in method.

Verify ceremonies with `go-webauthn` for the configured public origin.
Localhost has a separate relying party. Store challenges and their purpose
in Postgres and consume each once with `DELETE ... RETURNING`. Create the
account only after verification so abandoned sign-ups leave no accounts.
