package db

import (
	"context"
	"database/sql"
	"os"
	"testing"

	_ "github.com/jackc/pgx/v5/stdlib"
)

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

	if _, err := NewMigrationProvider(sqlDB); err != nil {
		t.Fatal(err)
	}
}

// TestMigrate runs the embedded migrations against a real Postgres. It's an
// integration test gated on DATABASE_URL (see `make db-up`), not part of
// the normal `go test ./...` run.
func TestMigrate(t *testing.T) {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("DATABASE_URL not set; run against `make db-up` to exercise this test")
	}

	sqlDB, err := sql.Open("pgx", dsn)
	if err != nil {
		t.Fatalf("open: %v", err)
	}
	defer func() {
		if err := sqlDB.Close(); err != nil {
			t.Errorf("close: %v", err)
		}
	}()

	if err := Migrate(context.Background(), sqlDB); err != nil {
		t.Fatalf("Migrate: %v", err)
	}
	// Running again should be a no-op, not an error: startup calls this on
	// every boot, including when nothing changed.
	if err := Migrate(context.Background(), sqlDB); err != nil {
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
