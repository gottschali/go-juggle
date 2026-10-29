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

	"github.com/gottschali/go-juggle/internal/db"
	"github.com/gottschali/go-juggle/internal/db/dbtest"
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
	if err != nil {
		t.Fatalf("open: %v", err)
	}
	defer func() {
		if err := sqlDB.Close(); err != nil {
			t.Errorf("close: %v", err)
		}
	}()

	if _, err := db.NewMigrationProvider(sqlDB); err != nil {
		t.Fatal(err)
	}
}

// TestMigrate checks the migrations against a real Postgres (gated on
// DATABASE_URL, see `make test`). dbtest already ran them on an empty
// database to build its template, so this one starts migrated.
func TestMigrate(t *testing.T) {
	sqlDB := openTestDB(t)

	// Running again should be a no-op, not an error: startup calls this on
	// every boot, including when nothing changed.
	if err := db.Migrate(context.Background(), sqlDB); err != nil {
		t.Fatalf("Migrate (second run): %v", err)
	}

	wantTables := []string{
		"users", "sessions",
		"tricks", "trick_lists", "trick_list_items",
		"siteswaps",
		"tags", "trick_tags", "trick_references",
		"builtin_seed",
	}
	const q = `SELECT count(*) FROM information_schema.tables WHERE table_name = $1`
	for _, table := range wantTables {
		var count int
		if err := sqlDB.QueryRow(q, table).Scan(&count); err != nil {
			t.Fatalf("verify %s exists: %v", table, err)
		}
		if count != 1 {
			t.Errorf("expected table %s to exist after migration, got count=%d", table, count)
		}
	}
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
	if err != nil {
		t.Fatal(err)
	}
	for _, source := range provider.ListSources() {
		before := schemaSnapshot(t, sqlDB)
		if _, err := provider.UpByOne(ctx); err != nil {
			t.Fatalf("up %s: %v", filepath.Base(source.Path), err)
		}
		if _, err := provider.Down(ctx); err != nil {
			t.Fatalf("down %s: %v", filepath.Base(source.Path), err)
		}
		if after := schemaSnapshot(t, sqlDB); after != before {
			t.Fatalf("%s: Down does not undo Up; the schema differs:\n%s",
				filepath.Base(source.Path), lineDiff(before, after))
		}
		if _, err := provider.UpByOne(ctx); err != nil {
			t.Fatalf("up %s again after its down: %v", filepath.Base(source.Path), err)
		}
	}
}

// scratchDatabase creates an empty database beside the one dsn names and
// drops it when the test ends.
func scratchDatabase(t *testing.T, dsn string) *sql.DB {
	t.Helper()
	admin, err := sql.Open("pgx", dsn)
	if err != nil {
		t.Fatalf("open: %v", err)
	}
	t.Cleanup(func() { _ = admin.Close() })

	name := fmt.Sprintf("juggle_migrations_%d", time.Now().UnixNano())
	if _, err := admin.Exec("CREATE DATABASE " + name); err != nil {
		t.Fatalf("create %s: %v", name, err)
	}
	t.Cleanup(func() {
		if _, err := admin.Exec("DROP DATABASE " + name + " WITH (FORCE)"); err != nil {
			t.Errorf("drop %s: %v", name, err)
		}
	})

	u, err := url.Parse(dsn)
	if err != nil {
		t.Fatalf("parse DATABASE_URL: %v", err)
	}
	u.Path = "/" + name
	db, err := sql.Open("pgx", u.String())
	if err != nil {
		t.Fatalf("open %s: %v", name, err)
	}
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
	if err != nil {
		t.Fatalf("snapshot schema: %v", err)
	}
	defer func() { _ = rows.Close() }()
	var lines []string
	for rows.Next() {
		var line string
		if err := rows.Scan(&line); err != nil {
			t.Fatalf("snapshot schema: %v", err)
		}
		lines = append(lines, line)
	}
	if err := rows.Err(); err != nil {
		t.Fatalf("snapshot schema: %v", err)
	}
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
