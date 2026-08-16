package db

import (
	"context"
	"database/sql"
	"os"
	"testing"

	_ "github.com/jackc/pgx/v5/stdlib"
)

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

	const q = `SELECT count(*) FROM information_schema.tables WHERE table_name = 'trick_list_items'`
	var count int
	if err := sqlDB.QueryRow(q).Scan(&count); err != nil {
		t.Fatalf("verify table exists: %v", err)
	}
	if count != 1 {
		t.Fatalf("expected trick_list_items table to exist after migration, got count=%d", count)
	}
}
