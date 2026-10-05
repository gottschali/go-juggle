-- name: GetBuiltinSeedChecksum :one
SELECT checksum FROM builtin_seed WHERE name = $1;

-- name: SetBuiltinSeedChecksum :exec
INSERT INTO builtin_seed (name, checksum, applied_at)
VALUES ($1, $2, $3)
ON CONFLICT (name) DO UPDATE SET checksum = excluded.checksum, applied_at = excluded.applied_at
WHERE builtin_seed.checksum IS DISTINCT FROM excluded.checksum;

-- name: LockBuiltinSeed :exec
-- Transaction-scoped: concurrently starting servers (a rolling deploy)
-- take turns loading the built-in data instead of racing on its unique
-- indexes. The key is arbitrary but fixed.
SELECT pg_advisory_xact_lock(7210431);
