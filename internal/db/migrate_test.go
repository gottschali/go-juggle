package db_test

import (
	"context"
	"database/sql"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gottschali/go-juggle/internal/db"
	"github.com/gottschali/go-juggle/internal/db/dbtest"
	"github.com/gottschali/go-juggle/internal/must"
	_ "github.com/jackc/pgx/v5/stdlib"
)

func TestMain(m *testing.M) { os.Exit(dbtest.Main(m)) }

// TestMigrationVersionsUnique builds the provider without a database: goose
// collects the embedded migrations up front and rejects two files sharing a
// version number, which otherwise only surfaces when the server starts. Two
// branches that each add the next-numbered migration merge cleanly in git,
// so this is the check that catches it.
func TestMigrationVersionsUnique(t *testing.T) {
	// sql.Open doesn't connect, so no Postgres is needed here.
	sqlDB, err := sql.Open("pgx", "")
	require.NoError(t, err, "open")
	defer func() {
		require.NoError(t, sqlDB.Close(), "close")
	}()

	must.OK(db.NewMigrationProvider(sqlDB))(t)
}

// TestMigrate checks the migrations against a real Postgres (gated on
// DATABASE_URL, see `make test`). dbtest already ran them on an empty
// database to build its template, so this one starts migrated.
func TestMigrate(t *testing.T) {
	sqlDB := openTestDB(t)

	// Running again should be a no-op, not an error: startup calls this on
	// every boot, including when nothing changed.
	err := db.Migrate(context.Background(), sqlDB)
	require.NoError(t, err, "Migrate (second run)")

	wantTables := []string{
		"users", "sessions",
		"tricks", "trick_library", "trick_lists", "trick_list_items",
		"siteswaps",
		"tags", "trick_tags", "trick_references",
		"builtin_seed",
	}
	const q = `SELECT count(*) FROM information_schema.tables WHERE table_name = $1`
	for _, table := range wantTables {
		var count int
		require.NoError(t, sqlDB.QueryRow(q, table).Scan(&count), "verify %s exists", table)
		assert.Equal(t, 1, count, "expected table %s to exist after migration, got count=%d", table, count)
	}
}

func TestMigrateTrickLibraryBackfill(t *testing.T) {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("DATABASE_URL not set")
	}
	ctx := context.Background()
	sqlDB := scratchDatabase(t, dsn)
	provider := must.OK(db.NewMigrationProvider(sqlDB))(t)
	must.OK(provider.UpTo(ctx, 48))(t)

	const owner = "00000000-0000-4000-8000-000000000001"
	const reader = "00000000-0000-4000-8000-000000000002"
	const live = "00000000-0000-4000-8000-000000000003"
	const deleted = "00000000-0000-4000-8000-000000000004"
	created := time.Date(2026, 1, 1, 12, 0, 0, 0, time.UTC)
	must.OK(sqlDB.ExecContext(ctx, `
		INSERT INTO users (id, email, username)
		VALUES ($1, 'owner@example.test', 'owner'), ($2, 'reader@example.test', 'reader')`, owner, reader))(t)
	must.OK(sqlDB.ExecContext(ctx, `
		INSERT INTO tricks (id, owner_id, name, created_at, created_by, updated_at, updated_by, deleted_at, deleted_by)
		VALUES ($2, $1, 'live', $4, $1, $4, $1, NULL, NULL),
		       ($3, $1, 'deleted', $4, $1, $4, $1, $4, $1)`, owner, live, deleted, created))(t)
	must.OK(sqlDB.ExecContext(ctx, `
		INSERT INTO trick_notes (user_id, trick_id, note, created_at, updated_at)
		VALUES ($1, $3, 'owner note', $4, $4), ($2, $3, 'reader note', $4, $4)`,
		owner, reader, live, created.Add(time.Hour)))(t)

	must.OK(provider.UpByOne(ctx))(t)
	var member, trick, visibility string
	var added time.Time
	rows := must.OK(sqlDB.QueryContext(ctx, `
		SELECT l.user_id, l.trick_id, l.added_at, t.visibility
		FROM trick_library l JOIN tricks t ON t.id = l.trick_id`))(t)
	defer func() { _ = rows.Close() }()
	require.True(t, rows.Next())
	require.NoError(t, rows.Scan(&member, &trick, &added, &visibility))
	assert.Equal(t, owner, member)
	assert.Equal(t, live, trick)
	assert.True(t, created.Equal(added))
	assert.Equal(t, "private", visibility)
	assert.False(t, rows.Next())
	require.NoError(t, rows.Err())
}

// TestMigrationsReverse checks that every migration's Down undoes its Up:
// for each one in turn, the schema after Up then Down must be the schema
// before Up. A Down that forgets an index or a constraint otherwise only
// shows when someone rolls back, and then as a later Up failing on
// something that already exists. It runs in a database of its own, so the
// rollbacks never touch the shared test database.
func TestMigrationsReverse(t *testing.T) {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("DATABASE_URL not set; run against `make db-up` to exercise this test")
	}
	ctx := context.Background()
	sqlDB := scratchDatabase(t, dsn)

	provider, err := db.NewMigrationProvider(sqlDB)
	require.NoError(t, err)
	for _, source := range provider.ListSources() {
		before := schemaSnapshot(t, sqlDB)
		_, err := provider.UpByOne(ctx)
		require.NoError(t, err, "up %s", filepath.Base(source.Path))
		must.OK(provider.Down(ctx))(t, "down %s", filepath.Base(source.Path))
		after := schemaSnapshot(t, sqlDB)
		require.Equal(t, before, after, "%s: Down does not undo Up; the schema differs:\n%s", filepath.Base(source.Path), lineDiff(before, after))
		must.OK(provider.UpByOne(ctx))(t, "up %s again after its down", filepath.Base(source.Path))
	}
}

// scratchDatabase creates an empty database beside the one dsn names and
// drops it when the test ends.
func scratchDatabase(t *testing.T, dsn string) *sql.DB {
	t.Helper()
	admin, err := sql.Open("pgx", dsn)
	require.NoError(t, err, "open")
	t.Cleanup(func() { _ = admin.Close() })

	name := fmt.Sprintf("juggle_migrations_%d", time.Now().UnixNano())
	must.OK(admin.Exec("CREATE DATABASE "+name))(t, "create %s", name)
	t.Cleanup(func() {
		must.OK(admin.Exec("DROP DATABASE "+name+" WITH (FORCE)"))(t, "drop %s", name)
	})

	u, err := url.Parse(dsn)
	require.NoError(t, err, "parse DATABASE_URL")
	u.Path = "/" + name
	db := must.OK(sql.Open("pgx", u.String()))(t, "open %s", name)
	t.Cleanup(func() { _ = db.Close() })
	return db
}

// schemaSnapshot describes the public schema as sorted lines: columns,
// constraints, indexes, enum values, functions (aggregates by signature)
// and triggers. Columns are listed by name, not position, since a Down
// that re-adds a column can only put it last. goose's own table is left
// out, and so are an extension's functions: 00001's Down keeps citext.
func schemaSnapshot(t *testing.T, db *sql.DB) string {
	t.Helper()
	const q = `
SELECT format('column %s.%s %s null=%s default=%s', table_name, column_name, udt_name, is_nullable, coalesce(column_default, '-'))
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name <> 'goose_db_version'
UNION ALL
SELECT format('constraint %s %s %s', c.conrelid::regclass, c.conname, pg_get_constraintdef(c.oid))
FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace
WHERE n.nspname = 'public' AND c.conrelid::regclass::text <> 'goose_db_version'
UNION ALL
SELECT format('index %s', indexdef)
FROM pg_indexes
WHERE schemaname = 'public' AND tablename <> 'goose_db_version'
UNION ALL
SELECT format('enum %s %s %s', t.typname, e.enumsortorder, e.enumlabel)
FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid JOIN pg_namespace n ON n.oid = t.typnamespace
WHERE n.nspname = 'public'
UNION ALL
SELECT format('function %s', CASE WHEN p.prokind IN ('f', 'p') THEN pg_get_functiondef(p.oid) ELSE format('%s %s', p.prokind, p.oid::regprocedure) END)
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_proc'::regclass AND d.objid = p.oid AND d.deptype = 'e')
UNION ALL
SELECT format('trigger %s', pg_get_triggerdef(tr.oid))
FROM pg_trigger tr JOIN pg_class c ON c.oid = tr.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND NOT tr.tgisinternal`
	rows, err := db.Query(q)
	require.NoError(t, err, "snapshot schema")
	defer func() { _ = rows.Close() }()
	var lines []string
	for rows.Next() {
		var line string
		require.NoError(t, rows.Scan(&line), "snapshot schema")
		lines = append(lines, line)
	}
	require.NoError(t, rows.Err(), "snapshot schema")
	sort.Strings(lines)
	return strings.Join(lines, "\n")
}

// lineDiff lists the lines only in before (-) and only in after (+).
func lineDiff(before, after string) string {
	in := func(s string) map[string]bool {
		m := map[string]bool{}
		for l := range strings.SplitSeq(s, "\n") {
			m[l] = true
		}
		return m
	}
	b, a := in(before), in(after)
	var out []string
	for l := range b {
		if !a[l] {
			out = append(out, "- "+l)
		}
	}
	for l := range a {
		if !b[l] {
			out = append(out, "+ "+l)
		}
	}
	sort.Strings(out)
	return strings.Join(out, "\n")
}
